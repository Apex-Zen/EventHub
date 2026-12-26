import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const require = createRequire(import.meta.url);

// Exercise the server pages and card components together without a production session.
function pages(user, rows, previews = {}) {
  const calls = [];
  const db = {
    rpc(fn, params, options) {
      if (fn === "account_dashboard") {
        calls.push([fn,params.p_role]);
        return {data:rows,error:null};
      }
      assert.equal(fn, "vendor_package_requests");
      assert.deepEqual(params, {p_request_id:null});
      assert.deepEqual(options, {count:"exact"});
      const pending = (previews.requests ?? []).filter(row => row.request_status === "pending");
      return {
        eq(field, value) {
          assert.deepEqual([field,value], ["request_status","pending"]);
          return this;
        },
        order(field, options) {
          calls.push(["order",field,options]);
          return this;
        },
        limit(n) {
          assert.equal(n, 1);
          return {data:pending.slice(0,n), count:pending.length, error:previews.requestError};
        },
      };
    },
    from(table) {
      assert.equal(table, "vendor_availability");
      return {
        select(fields) {
          assert.equal(fields, "available_date,availability_status");
          return this;
        },
        eq(field, value) {
          assert.deepEqual([field,value], ["vendor_id",user.vendor_id]);
          return this;
        },
        gte(field, value) { calls.push(["gte",field,value]); return this; },
        lt(field, value) {
          calls.push(["lt",field,value]);
          return {data:previews.dates ?? [], error:previews.diaryError};
        },
      };
    },
  };
  const cache = new Map();
  const mocks = {
    "next/navigation": {redirect: url => {throw new Error(url)}},
    "next/link": {default:"a",__esModule:true},
    "lib/server/account": {},
    "lib/server/auth": {
      getSessionUser: async()=>user,
      requireRole: (account,role)=>assert.ok(account.roles.includes(role)),
    },
    "lib/supabase/server": {createServerSupabaseClient:async()=>db},
  };
  function load(id) {
    if (mocks[id]) return mocks[id];
    if (cache.has(id)) return cache.get(id);
    const file = [".tsx",".ts","/index.ts"].map(ext=>id+ext).find(p=>fs.existsSync(p));
    if (!file) return require(id);
    const js=ts.transpileModule(fs.readFileSync(file,"utf8"),{
      fileName:file, compilerOptions:{jsx:ts.JsxEmit.ReactJSX, module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}
    }).outputText;
    const out={};
    cache.set(id,out);
    new Function("require","exports",js)(name=>load(name.startsWith(".")?path.posix.join(path.posix.dirname(file),name):name.replace(/^@\//,"")),out);
    return out;
  }
  return {calls,render:async role=>renderToStaticMarkup(await load("app/"+role+"/dashboard/page").default())};
}

const client={full_name:"Live Client",client_id:"a",roles:["client"],account_status:"active"};
const vendor={full_name:"Live Vendor",vendor_id:"b",roles:["vendor"],account_status:"active"};
test("both pages reject anonymous, inactive and mismatched sessions before reading data",async()=>{
  for(const [user,role,target] of [
    [null,"client","/login"],[null,"vendor","/login"],
    [client,"vendor","/client/dashboard"],[vendor,"client","/vendor/dashboard"],
    [{...client,account_status:"suspended"},"client","/login?error=account"]
  ]){
    const h=pages(user,{});
    await assert.rejects(h.render(role),{message:target});
    assert.deepEqual(h.calls,[]);
  }
});

test("client dashboard renders account events and empty states without demo names",async()=>{
  const rows={events:[]};
  const h=pages(client,rows);
  assert.match(await h.render("client"),/No upcoming events/);
  rows.events.push({id:"test",title:"My real event",statusText:"confirmed",tabCategory:"upcoming",subtitle:"Friday"});
  const html=await h.render("client");
  assert.match(html,/Live Client/);
  assert.match(html,/My real event/);
  assert.doesNotMatch(html,/Nadeesha|Perera–Silva/);
  assert.deepEqual(h.calls[0],["account_dashboard","client"]);
});

test("vendor dashboard renders only account-scoped data and handles empty collections",async()=>{
  const rows={profile:{business_name:"Studio Test",category:"Photography",verification_status:"pending"},services:[],portfolio:[],reviews:[],assignments:[],availability:[],pendingRequests:0,paidThisMonth:12345,pendingPayouts:0,heldInEscrow:0};
  const h=pages(vendor,rows);
  const empty=await h.render("vendor");
  assert.match(empty,/No services yet/);
  assert.match(empty,/No photos yet/);
  assert.match(empty,/No pending package requests/);
  rows.services.push({service_id:"s",service_name:"Portraits",base_price:2500,is_active:true});
  rows.reviews.push({review_id:"r",rating:5,comment:"Exactly on time",created_at:"2026-01-01"});
  const html=await h.render("vendor");
  for(const term of ["Live Vendor","Studio Test","Portraits","Exactly on time","12,345"]) assert.ok(html.includes(term),term);
  assert.doesNotMatch(html,/Kasun|62 reviews|Demo ledger|Ishara/);
  assert.deepEqual(h.calls[0],["account_dashboard","vendor"]);
});

function vendorRows() {
  return {
    profile:{business_name:"Studio",category:"Photography",verification_status:"verified"},
    services:[],portfolio:[],reviews:[],assignments:[],availability:[],pendingRequests:0,
    paidThisMonth:0,pendingPayouts:0,heldInEscrow:0,
  };
}

test("vendor preview links to the pending UUID and displays RPC totals and recent review scores",async()=>{
  const id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const rows = vendorRows();
  rows.reviews = [5,4].map(rating => ({rating,review_id:String(rating),created_at:"2026-01-01",comment:"Good work"}));
  const h = pages(vendor,rows,{requests:[
    {request_status:"expired",event_name:"Old request"},
    {request_status:"pending",request_id:id,event_name:"Studio opening",event_date:"2027-03-20",
      package_name:"Portrait package",client_name:"Client A",response_deadline:"2027-03-01T20:00:00Z",
      items:[{service_name:"Album",quantity:3}],vendor_total:12345.5},
    {request_status:"pending",request_id:"later"},
  ]});
  const html = await h.render("vendor");
  for (const value of ["/vendor/package-requests/"+id,"Studio opening","20/03/2027","Portrait package",
    "Client A","02/03/2027","01:30","Album × 3","LKR 12,345.5","4.5","Good work"]) assert.ok(html.includes(value),value);
  assert.doesNotMatch(html,/Old request|No pending package requests/);
  assert.match(html.replace(/<[^>]*>/g," "),/Requests waiting\s+2\s+Requests awaiting review/);
  assert.deepEqual(h.calls.filter(([op])=>op==="order"),[
    ["order","response_deadline",{nullsFirst:false}],["order","request_id",undefined],
  ]);
});

test("Colombo January includes the whole month and uses Diary states independently of assignments",async t=>{
  t.mock.timers.enable({apis:["Date"],now:Date.parse("2026-12-31T19:00:00Z")});
  const rows = vendorRows();
  rows.assignments.push({date:"2027-01-04",status:"confirmed",eventName:"Other"});
  const dates = ["booked","reserved","unavailable","available"].map((availability_status,i)=>({
    available_date:"2027-01-0"+(i+1),availability_status,
  }));
  const h = pages(vendor,rows,{dates});
  const html = await h.render("vendor");
  assert.deepEqual(h.calls.slice(1,3),[["gte","available_date","2027-01-01"],["lt","available_date","2027-02-01"]]);
  for (const [i,label] of ["Booked","Held","Blocked","Free","Free"].entries()) {
    assert.ok(html.includes(`title="${i+1} January 2027 · ${label}"`));
  }
});

test("failed preview reads show errors without a false empty list or free dates",async()=>{
  const error = {message:"private database detail"};
  const html = await pages(vendor,vendorRows(),{diaryError:error,requestError:error}).render("vendor");
  assert.match(html,/Package requests unavailable/);
  assert.match(html,/Could not load diary availability/);
  assert.doesNotMatch(html,/No pending package requests|· Free|private database detail/);
});
