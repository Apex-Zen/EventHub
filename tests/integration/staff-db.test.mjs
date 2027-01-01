// Run with NODE_PATH pointing at a temporary installation of @electric-sql/pglite.
import { createRequire } from 'node:module'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import test from 'node:test'
const { PGlite } = createRequire(import.meta.url)('@electric-sql/pglite')

test('staff event lifecycle and isolation', async t => {
  const db = new PGlite()
  t.after(() => db.close())
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql as 'select null::uuid';`)
  for (const file of fs.readdirSync('database/migrations').filter(f=>/^00[1-9]_.*\.sql$|^(010_staff_operations|024_staff_service_access)\.sql$/.test(f)).sort()) {
    await db.exec(fs.readFileSync('database/migrations/'+file,'utf8').replace('CREATE EXTENSION IF NOT EXISTS "pgcrypto";',''))
  }
  const id = crypto.randomUUID(), event = crypto.randomUUID(), other = crypto.randomUUID()
  await db.exec(`
    insert into users(user_id,email,full_name) values('${id}','test@example.org','Staff');
    insert into roles(role_name) values('office_staff');
    insert into user_roles(user_id,role_id) select '${id}',role_id from roles;
    insert into clients(user_id) values('${id}');
    insert into staff_profiles(user_id,job_title) values('${id}','Coordinator');
    insert into events(event_id,client_id,event_name,event_type,event_date,event_status)
      select e,client_id,'Demo','test',current_date,'in_progress' from clients,
        unnest(array['${event}'::uuid,'${other}'::uuid]) e;
    insert into event_staff_assignments(event_id,staff_id,assigned_by,duty,assignment_status)
      select '${event}',staff_id,'${id}','Coordinator','active' from staff_profiles;
    set role authenticated;`)
  const call = async (op,p={},e=event) => (await db.query(
    'select staff_event($1,$2,$3,$4,0,20) as data',[id,e,op,JSON.stringify(p)])).rows[0].data
  await assert.rejects(call('dashboard'),{code:'42501'})
  await db.exec('set role service_role')
  await assert.rejects(call('dashboard',{},other),{code:'P0002'})
  const task=await call('write_tasks',{time:'09:00',task:'Setup',who:'Crew'})
  await assert.rejects(call('write_completion'),{code:'P4090'})
  await call('write_task_status',{id:task.task_id,done:true})
  await call('write_incidents',{title:'Delay',detail:'Traffic'})
  await call('write_messages',{channel:'client',body:'Hello'})
  await call('write_guests',{guests:[{name:'Guest',phone:'+94123456789'}]})
  const guest=(await call('guests'))[0].guest_id
  const invite={guest_ids:[guest],channel:'sms',template:'Hello'}
  await assert.rejects(call('write_invitations',{...invite,guest_ids:[guest,crypto.randomUUID()]}),{code:'P0002'})
  assert.deepEqual(await call('invitations'),[])
  await call('write_invitations',invite)
  await assert.rejects(call('write_invitations',invite),{code:'P4090'})
  assert.equal((await call('invitations'))[0].invitation_token,undefined)
  assert.equal((await call('messages',{channel:'client'})).length,1)
  for(const op of ['tasks','vendors','incidents','activity']) assert.ok(Array.isArray(await call(op)))
  await call('write_completion')
  assert.equal((await call('dashboard')).status,'completed')
  await assert.rejects(call('write_tasks'),{code:'P0002'})
  await db.exec("reset role; update staff_profiles set staff_status='inactive'; set role service_role")
  await assert.rejects(call('dashboard'),{code:'42501'})
})
