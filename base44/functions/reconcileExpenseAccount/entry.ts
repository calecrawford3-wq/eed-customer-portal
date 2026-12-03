import { allRecords, reconcileOne } from '../../shared/expensePosting.ts';
import {createClientFromRequest} from 'npm:@base44/sdk@0.8.54';
const list=(v:any):any[]=>Array.isArray(v)?v:v?.items||[];
export default async function(req:Request){
 if(req.method!=='POST')return Response.json({error:'POST required'},{status:405});
 const sdk=createClientFromRequest(req),user=await sdk.auth.me();
 if(user?.role!=='admin')return Response.json({error:'Admin required'},{status:403});
 const {expense_id}=await req.json().catch(()=>({}));
 if(typeof expense_id!=='string'||!expense_id)return Response.json({error:'Expense ID required'},{status:400});
 const e=sdk.asServiceRole.entities;
 const [expenses,accounts,ledger]=await Promise.all([e.Expense.filter({id:expense_id}),allRecords(e.VirtualAccount),allRecords(e.VirtualLedgerEntry,{source_type:'expense',source_id:expense_id})]);
 const x=list(expenses)[0];
 if(!x)return Response.json({error:'Expense not found'},{status:404});
 const changes=await reconcileOne(e,x,accounts,ledger);
 return Response.json({ok:true,posted:changes.length});
}
