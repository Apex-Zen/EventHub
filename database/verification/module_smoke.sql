-- Run as database owner in SQL Editor. All test rows are rolled back twice.
begin;
set local lock_timeout='2s';
set local statement_timeout='15s';
set local search_path=public,pg_temp;
do $test$
declare
 m uuid:=gen_random_uuid(); s uuid:=gen_random_uuid(); c uuid:=gen_random_uuid();
 ev uuid:=gen_random_uuid(); pub uuid:=gen_random_uuid(); g uuid:=gen_random_uuid();
 pgate uuid:=gen_random_uuid(); sid uuid:=gen_random_uuid(); pkg uuid:=gen_random_uuid();
 b uuid:=gen_random_uuid(); tid uuid:=gen_random_uuid(); oid uuid:=gen_random_uuid();
 item uuid:=gen_random_uuid(); code text:=gen_random_uuid()::text;
 today date:=(now() at time zone 'Asia/Colombo')::date;
 p jsonb; inc uuid; res jsonb; passcode text:=gen_random_uuid()::text;
begin
 if exists(select from pg_trigger t join pg_class r on r.oid=t.tgrelid
 where r.relnamespace='public'::regnamespace and not t.tgisinternal and not (r.relname='users' and t.tgname in ('trg_users_updated_at','protect_user_account') and (t.tgtype::int & 4)=0) and t.tgenabled<>'D'
 and r.relname in ('users','clients','user_roles','staff_profiles','events','event_gates','gate_assignments','packages','bookings','ticket_tiers','ticket_orders','ticket_order_items','tickets','payments','receipts','notifications','audit_logs','incidents','incident_timeline','event_guests','invitations','rsvp_responses','guest_access','ticket_checkins','payment_dues','payment_attempts','payment_webhook_events'))
 then raise exception 'Check application triggers before testing'; end if;
 begin
 insert into users(user_id,email,full_name) values(m,m||'@example.test','QA Host'),(s,s||'@example.test','QA Staff');
 insert into clients(client_id,user_id) values(c,m);
 insert into user_roles(user_id,role_id) select case role_name when 'gate_staff' then s else m end,role_id from roles where role_name in ('gate_staff','event_manager');
 insert into staff_profiles(staff_id,user_id,job_title) values(sid,s,'Gate');
 insert into events(event_id,client_id,event_name,event_type,event_visibility,event_date,start_time,event_status)
 values(ev,c,'QA private','Wedding','private',today+2,'18:00','confirmed'),(pub,c,'QA public','Concert','public',today,'18:00','confirmed');
 insert into event_gates(gate_id,event_id,gate_name) values(g,ev,'QA gate'),(pgate,pub,'QA public gate');
 insert into gate_assignments(gate_id,staff_id) values(g,sid),(pgate,sid);
 insert into packages(package_id,event_id,created_by,package_name,total_amount,package_status) values(pkg,ev,m,'QA package',1000,'booked');
 insert into bookings(booking_id,package_id,client_id,booking_number) values(b,pkg,c,b::text);
 insert into ticket_tiers(tier_id,event_id,tier_name,price,capacity) values(tid,pub,'QA',100,2);
 insert into ticket_orders(ticket_order_id,event_id,buyer_name,buyer_email,order_number,total_amount,order_status) values(oid,pub,'QA',s||'@example.test',code,100,'paid');
 insert into ticket_order_items(order_item_id,ticket_order_id,tier_id,quantity,unit_price) values(item,oid,tid,1,100);
 insert into tickets(order_item_id,event_id,tier_id,ticket_code) values(item,pub,tid,code);
 set local role service_role;
 p:=pay_start(m,b,'deposit_20',gen_random_uuid(),null,1800,0);
 if (p->>'amount')::numeric is distinct from 200 then raise exception 'deposit'; end if;
 perform pay_notify((p->>'order_id')::uuid,code,200,'2');
 if not exists(select from receipts where payment_id=(p->>'order_id')::uuid) then raise exception 'receipt'; end if;
 perform guest_manage(m,ev,'issue',jsonb_build_object('gateId',g,'guest','QA guest','digest',code,'closesAt',now()+interval '1 day','expiresAt',now()+interval '4 days'));
 res:=guest_reply(code,'yes',passcode);
 if res->>'pass' is distinct from passcode then raise exception 'RSVP'; end if;
 reset role;
 update events set event_date=today where event_id=ev;
 set local role service_role;
 res:=scanner_run('scan',ev::text,s,null,jsonb_build_object('code',passcode));
 if res->>'outcome' is distinct from 'allowed' then raise exception 'guest admission'; end if;
 res:=scanner_run('scan',pub::text,s,null,jsonb_build_object('code',code));
 if res->>'outcome' is distinct from 'allowed' then raise exception 'ticket admission'; end if;
 res:=scanner_run('scan',pub::text,s,null,jsonb_build_object('code',code));
 if res->>'reason' is distinct from 'already_used' then raise exception 'duplicate'; end if;
 inc:=(scanner_run('incident',pub::text,s,null,'{"description":"QA"}')->>'incidentId')::uuid;
 perform manager_incidents(m,'resolve',inc,0,'QA resolved');
 if not exists(select from incidents where incident_id=inc and incident_status='resolved') then raise exception 'resolution'; end if;
 perform manager_reports(m,'audit');
 perform manager_reports(m,'disputes');
 perform scanner_run('report',pub::text,m,null,'{}');
 raise exception using errcode='ZX001',message='rollback fixtures';
 exception when sqlstate 'ZX001' then null;
 end;
 if exists(select from users where user_id in(m,s)) or exists(select from events where event_id in(ev,pub)) then raise exception 'cleanup failed'; end if;
end $test$;
rollback;
select 'rollback passed' as result;
