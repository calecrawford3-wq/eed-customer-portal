import {camEvents,timingPair} from './camTiming.js';
const text = x=>String(x??'').trim().slice(0,80);
function measuredFields(fields){return {open:String(fields.open),close:String(fields.close),openWhen:fields.openWhen,closeWhen:fields.closeWhen,target:''};}
export function buildCamSnapshot({intake,exhaust,checkingLift,intakePart,exhaustPart}) {
 const i=camEvents('intake',intake),e=camEvents('exhaust',exhaust),lift=Number(checkingLift);
 if(!i||!e)throw Error('Enter valid measured opening and closing events for both cams.');
 if(String(checkingLift??'').trim()===''||!Number.isFinite(lift)||lift<=0||lift>=1)throw Error('Enter a checking lift in inches.');
 return {version:1,intake:measuredFields(intake),exhaust:measuredFields(exhaust),checkingLift:lift,intakePart:text(intakePart),exhaustPart:text(exhaustPart)};
}
export function readCamSnapshot(row){
 try{const s=JSON.parse(row?.measurement_json||'');if(s.version!==1)return null;const snap=buildCamSnapshot(s);const i=camEvents('intake',snap.intake),e=camEvents('exhaust',snap.exhaust);return {...snap,i,e,pair:timingPair(i,e)};}catch{return null;}
}
