import { allRecords, reconcileOne } from '../../shared/expensePosting.ts';
import {createClientFromRequest} from 'npm:@base44/sdk@0.8.54';
const list=(v:any):any[]=>Array.isArray(v)?v:v?.items||[];
export default async function(req:Request){
 if(req.method!=='POST')return Response.json({error:'POST required'},{status:405});
 const sdk=createClientFromRequest(req),user=await sdk.auth.me();
 if(user?.role!=='admin')return Response.json({error:'Admin required'},{status:403});
 const e=sdk.asServiceRole.entities;
 const [expenses,accounts,ledger]=await Promise.all([allRecords(e.Expense),allRecords(e.VirtualAccount),allRecords(e.VirtualLedgerEntry,{source_type:'expense'})]);
 let corrected=0;
 for(const x of expenses) if((await reconcileOne(e,x,accounts,ledger)).length) corrected++;
 return Response.json({ok:true,checked:expenses.length,corrected});
}
