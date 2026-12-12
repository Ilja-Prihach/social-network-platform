export interface VoiceGesture { id:number; x:number; y:number; started:number; locked:boolean; rtl:boolean }
export function moveVoiceGesture(gesture:VoiceGesture,x:number,y:number):'cancel'|'lock'|null {
  if(gesture.locked)return null;
  if((x-gesture.x)*(gesture.rtl?-1:1)<=-80)return 'cancel';
  if(y-gesture.y<=-60){gesture.locked=true;return 'lock';}
  return null;
}
export function endVoiceGesture(gesture:VoiceGesture,now:number,requesting:boolean,event:'release'|'cancel'='release'):'locked'|'cancel'|'send' {
  if(event==='cancel')return 'cancel';
  if(gesture.locked || now-gesture.started<200)return 'locked';
  return requesting?'cancel':'send';
}
