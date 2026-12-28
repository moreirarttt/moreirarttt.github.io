-- Moreirart: emails for each booking request, sent with Resend. Run in Supabase > SQL Editor, after bookings.sql.
--   1. Thiago gets an alert, without the client's name, contact or idea: those stay in the admin.
--   2. The client gets a confirmation, only if they asked for the reply by email.
-- Needs moreirart.com verified in Resend, and the Resend key in Supabase > Vault, in a secret called
-- resend_key. Never write the key here: this file is public. Without it, requests are saved and no email is sent.
-- One transaction: if anything fails, nothing changes. Safe to run again.

begin;

create extension if not exists pg_net;

create or replace function private.html_text(input text)
returns text language sql immutable set search_path = '' as $$
  select replace(replace(replace(replace(input, '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;');
$$;

-- The look of both emails. rows: {{"Label", "value"}, ...}, and the ones without a value are left out.
create or replace function private.email_html(title text, intro text, rows text[], button text, link text, note text)
returns text language sql immutable set search_path = '' as $$
  select '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>' || private.html_text(title) || '</title></head>'
    || '<body style="margin:0;padding:0;background:#ffffff;">'
    || '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#ffffff;"><tr><td align="center" style="padding:32px 20px;">'
    || '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:520px;font-family:Helvetica Neue,Helvetica,Arial,sans-serif;font-size:16px;line-height:1.55;color:#0a0a0a;">'
    || '<tr><td style="padding-bottom:28px;font-weight:700;">Moreirart</td></tr>'
    || '<tr><td style="padding-bottom:12px;font-family:Arial Black,Helvetica Neue,Arial,sans-serif;font-weight:900;font-size:28px;line-height:1.15;letter-spacing:-.5px;">' || private.html_text(title) || '</td></tr>'
    || '<tr><td style="padding-bottom:24px;">' || private.html_text(intro) || '</td></tr>'
    || '<tr><td><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-bottom:1px solid #dcdcdc;">'
    || coalesce((select string_agg(
         '<tr><td width="96" valign="top" style="padding:12px 0;border-top:1px solid #dcdcdc;color:#595959;">' || private.html_text(rows[i][1])
         || '</td><td valign="top" style="padding:12px 0;border-top:1px solid #dcdcdc;word-break:break-word;">' || private.html_text(rows[i][2]) || '</td></tr>', '' order by i)
       from generate_subscripts(rows, 1) i where rows[i][2] is not null), '')
    || '</table></td></tr>'
    || '<tr><td style="padding:28px 0;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td align="center" bgcolor="#0a0a0a" style="background:#0a0a0a;">'
    || '<a href="' || private.html_text(link) || '" style="display:block;padding:15px 20px;color:#ffffff;font-weight:700;text-decoration:none;">' || private.html_text(button) || '</a></td></tr></table></td></tr>'
    || '<tr><td style="padding-top:20px;border-top:1px solid #dcdcdc;font-size:13px;line-height:1.5;color:#595959;">' || private.html_text(note)
    || '<br><br>Moreirart. Thiago Moreira, 120 Baggot Lane, Ballsbridge, Dublin, D04 WK59, Ireland.<br>'
    || '<a href="https://moreirart.com/privacy.html" style="color:#595959;text-decoration:underline;">Privacy</a></td></tr>'
    || '</table></td></tr></table></body></html>';
$$;

-- pg_net sends in the background after the request is saved, so the visitor never waits for it.
create or replace function private.send_email(key text, once text, recipient text, subject text, title text, intro text, rows text[], button text, link text, note text)
returns void language sql volatile set search_path = '' as $$
  select net.http_post(
    url := 'https://api.resend.com/emails',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || btrim(key), 'Idempotency-Key', once),
    body := jsonb_build_object(
      'from', 'Moreirart <bookings@moreirart.com>',
      'to', recipient,
      'reply_to', 'moreirartthiago@gmail.com',
      'subject', subject,
      'html', private.email_html(title, intro, rows, button, link, note),
      'text', concat_ws(E'\n\n', title, intro,
        (select string_agg(rows[i][1] || ': ' || rows[i][2], E'\n' order by i) from generate_subscripts(rows, 1) i where rows[i][2] is not null),
        button || ': ' || link, note, 'Moreirart. Privacy: https://moreirart.com/privacy.html')),
    timeout_milliseconds := 10000);
$$;

create or replace function private.notify_request()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  key text;
  size_text text := case new.size when 'small' then 'Up to 10 cm' when 'medium' then '10 to 20 cm' when 'large' then 'Over 20 cm' else 'Not sure yet' end;
  day_text text := to_char(new.day, 'FMDay, FMDD FMMonth');
  first_name text := split_part(new.name, ' ', 1);
begin
  select decrypted_secret into key from vault.decrypted_secrets where name = 'resend_key';
  if coalesce(key, '') = '' then return new; end if;

  perform private.send_email(key, 'alert-' || new.id, 'moreirartthiago@gmail.com',
    case when new.from_ad then 'New request from your ad' else 'New request from your site' end,
    case when new.from_ad then 'New request from your ad' else 'New request from your site' end,
    'Someone is waiting for your reply. The idea and the contact are in the admin.',
    array[['Where', new.placement], ['Size', size_text], ['Date', coalesce(day_text, 'No date picked')],
      ['Reply on', case new.channel when 'whatsapp' then 'WhatsApp' when 'email' then 'Email' else 'Instagram' end]],
    'Open the request', 'https://moreirart.com/admin.html#requests',
    'You get this for each request sent from moreirart.com.');

  -- Anyone can type any address in the form. So this email never repeats text the visitor wrote freely,
  -- and one address gets at most one a day.
  if new.channel = 'email' and not exists (select 1 from public.booking_requests b
    where b.id <> new.id and b.channel = 'email' and lower(b.contact) = lower(new.contact) and b.created_at > now() - interval '1 day') then
    perform private.send_email(key, 'confirmation-' || new.id, new.contact,
      'I got your tattoo request',
      case when first_name ~ '^[[:alpha:]''-]{2,20}$' then 'Got it, ' || first_name || '.' else 'Got it.' end,
      'Your request is with me and I will reply to this email address. '
        || case when new.day is null then 'We choose the date together. Nothing is booked until I confirm.' else 'The date is only booked once I confirm.' end,
      array[['Where', case when new.placement in ('Forearm', 'Upper arm', 'Hand', 'Leg', 'Back', 'Chest', 'Ribs', 'Neck') then new.placement end],
        ['Size', size_text], ['Date', day_text]],
      'Send photos on WhatsApp', 'https://wa.me/353838257351?text=Hi%20Thiago!%20I%20just%20sent%20a%20request%20on%20your%20site.%20Here%20are%20my%20reference%20photos.',
      'You get this because this address was used in the booking form on moreirart.com. If it was not you, ignore it or reply and I will delete the request.');
  end if;
  return new;
exception when others then
  -- A problem with the emails must never lose the request.
  raise warning 'notify_request: %', sqlerrm;
  return new;
end $$;
revoke all on function private.html_text(text), private.email_html(text, text, text[], text, text, text),
  private.send_email(text, text, text, text, text, text, text[], text, text, text), private.notify_request() from public, anon, authenticated;

drop trigger if exists notify_request on public.booking_requests;
create trigger notify_request after insert on public.booking_requests
  for each row execute function private.notify_request();

commit;

-- Check: email_on true, visitor_calls false. key_saved turns true once the key is in the Vault.
select exists (select 1 from pg_trigger where tgname = 'notify_request' and tgrelid = 'public.booking_requests'::regclass and tgenabled = 'O') as email_on,
  has_function_privilege('anon', 'private.notify_request()', 'execute') as visitor_calls,
  exists (select 1 from vault.decrypted_secrets where name = 'resend_key' and decrypted_secret like 're\_%') as key_saved;
