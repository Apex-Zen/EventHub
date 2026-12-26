import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const require = createRequire(import.meta.url);

// Exercise the server pages and card components together without a production session.
function pages(user, rows) {
  const calls = [];
  const db = {
    rpc: async (fn, params) => {
      calls.push([fn,params.p_role]);
      return {data:rows,error:null};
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
  rows.services.push({service_id:"s",service_name:"Portraits",base_price:2500,is_active:true});
  rows.reviews.push({review_id:"r",rating:5,comment:"Exactly on time",created_at:"2026-01-01"});
  const html=await h.render("vendor");
  for(const term of ["Live Vendor","Studio Test","Portraits","Exactly on time","12,345"]) assert.ok(html.includes(term),term);
  assert.doesNotMatch(html,/Kasun|62 reviews|Demo ledger|Ishara/);
  assert.deepEqual(h.calls[0],["account_dashboard","vendor"]);
});
