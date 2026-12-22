// Cam timing measured in crankshaft degrees at a common checking lift.
const choices={intake:{open:{BTDC:1,ATDC:-1},close:{ABDC:1,BBDC:-1}},exhaust:{open:{BBDC:1,ABDC:-1},close:{ATDC:1,BTDC:-1}}};
function num(value){if(value===''||value===null||value===undefined)return null;const n=Number(value);return Number.isFinite(n)?n:null;}
export function signedEvent(side,event,angle,when){const n=num(angle),sign=choices[side]?.[event]?.[when];return n===null||n<0||n>180||!sign?null:n*sign;}
export function camEvents(side,fields){
 const open=signedEvent(side,'open',fields.open,fields.openWhen),close=signedEvent(side,'close',fields.close,fields.closeWhen);
 if(open===null||close===null)return null;
 const duration=180+open+close, center=duration/2-(side==='intake'?open:close);
 if(duration<=0||duration>=360||center<=0||center>=180)return null;
 return {open,close,duration,center};
}
export function eventText(side,event,n){
 const [positive,negative]=Object.keys(choices[side][event]);
 return Math.abs(n).toLocaleString('en-US',{maximumFractionDigits:2})+'° '+(n>=0?positive:negative);
}
export function timingPair(intake,exhaust){
 if(!intake||!exhaust)return null;
 return {lsa:(intake.center+exhaust.center)/2,overlap:intake.open+exhaust.close};
}
export function targetCam(side,measured,target){
 const t=num(target);if(!measured||t===null||t<=0||t>=180)return null;
 // Advance moves both events earlier: larger signed opening, smaller signed closing.
 const advance=side==='intake'?measured.center-t:t-measured.center;
 const open=measured.open+advance,close=measured.close-advance;
 if(Math.abs(open)>180||Math.abs(close)>180)return null;
 return {open,close,center:t,duration:measured.duration,advance,gearDegrees:Math.abs(advance)/2};
}
export const blankCam=(side)=>({open:'',close:'',openWhen:side==='intake'?'BTDC':'BBDC',closeWhen:side==='intake'?'ABDC':'ATDC',target:''});
export const exampleCam=(side)=>side==='intake'?{open:'3',close:'29',openWhen:'ATDC',closeWhen:'ABDC',target:'106'}:{open:'40',close:'5',openWhen:'BBDC',closeWhen:'BTDC',target:'112'};
