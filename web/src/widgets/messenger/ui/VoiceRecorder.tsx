'use client';
import { useEffect, useRef, useState } from 'react';
import { useDictionary } from 'next-intlayer';
import { voiceContent } from '@/entities/message';
import { useVoiceRecording, useVoiceMessage, moveVoiceGesture, endVoiceGesture, completeVoiceOperation, type VoiceGesture } from '@/features/messaging';
import { Icon } from '@/shared/ui/Icon';
import { VoicePlayer } from './VoicePlayer';
import { VoiceWaveform } from './VoiceWaveform';
import styles from './Messenger.module.scss';

export function VoiceRecorder({actor,conversation,disabled,replyToId,onSent,onActiveChange}: {
  actor:string;conversation:string;disabled:boolean;replyToId?:string;
  onSent:(replyToId?:string)=>void;onActiveChange:(active:boolean)=>void;
}) {
  const voice=useVoiceRecording(actor,conversation), delivery=useVoiceMessage(actor,conversation,onSent);
  const text=useDictionary(voiceContent);
  const [locked,setLocked]=useState(false),[finishing,setFinishing]=useState(false);
  const [drag,setDrag]=useState({x:0,y:0});
  const gesture=useRef<VoiceGesture|null>(null), suppressClick=useRef(false), operation=useRef(0);
  const root=useRef<HTMLDivElement>(null);
  const active=voice.phase!=='idle' || delivery.phase!=='idle';
  const pending=['uploading','sending'].includes(delivery.phase);
  useEffect(()=>{onActiveChange(active);},[active,onActiveChange]);
  const pausePlayback=()=>root.current?.ownerDocument.querySelectorAll<HTMLMediaElement>('audio[data-messaging-voice]').forEach((node)=>node.pause());
  const discard=()=>{
    if(!delivery.cancel())return;
    operation.current++;gesture.current=null;voice.cancel();setLocked(false);setFinishing(false);setDrag({x:0,y:0});
  };
  useEffect(()=>()=>{operation.current++;},[]);
  const finish=async(retry=false)=>{
    if(finishing || pending)return;
    setFinishing(true);setLocked(true);setDrag({x:0,y:0});
    await completeVoiceOperation(operation,async(isCurrent)=>{
      if(retry)return delivery.retry();
      const snapshot=await voice.stop();
      return snapshot&&isCurrent()?delivery.send(snapshot,replyToId):false;
    },()=>{voice.cancel();setLocked(false);},()=>setFinishing(false));
  };
  const cancelPointer=(pointerId:number)=>{
    const current=gesture.current;
    if(current?.id!==pointerId)return;
    if(endVoiceGesture(current,performance.now(),voice.phase==='requesting','cancel')==='cancel')discard();
  };
  const seconds=Math.floor(voice.elapsed/1000),time=`${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`;
  const preview=voice.phase==='paused' || voice.phase==='preview';
  const error=delivery.error as {data?:{error?:{code?:string}}}|null;
  return <div ref={root} className={`${styles.voice_control} ${active?styles.voice_control_active:''}`}>
    {active && <div className={styles.voice_recording_panel}>
      <button type="button" className={styles.voice_aux_button} onClick={discard} disabled={delivery.phase==='sending'}
        title={text.cancel.value} aria-label={text.cancel.value}><span aria-hidden="true"><Icon iconId="trash-outline" /></span></button>
      <div className={styles.voice_recording_body}>
        {voice.phase==='requesting' ? <span role="status">{text.requesting.value}</span> : <>
          {preview && voice.url ? <VoicePlayer key={voice.url} src={voice.url} durationMs={voice.elapsed} waveform={voice.waveform} preview /> :
            <div className={styles.voice_live}><span className={styles.voice_timer}><span aria-hidden="true">●</span> {time}</span><VoiceWaveform values={voice.waveform} /></div>}
          {voice.phase==='recording' && !locked && <span className={styles.voice_gesture_hint}>{text.slideCancel.value} · {text.slideLock.value}</span>}
          {voice.phase==='recording' && locked && <span className={styles.voice_gesture_hint}>{text.locked.value} · {text.limit.value}</span>}
        </>}
        {pending && <div className={styles.voice_delivery_status} role="status">
          <progress value={delivery.progress} max={100} aria-label={text.sending.value}/><span>{text.sending.value} {delivery.phase==='uploading'?`${delivery.progress}%`:''}</span>
        </div>}
        {delivery.phase==='error' && <p role="alert" className={styles.voice_inline_error}>{error?.data?.error?.code==='VOICE_TOO_LONG'?text.limit.value:text.sendFailed.value}</p>}
      </div>
      {!delivery.hasAttempt && locked && voice.phase==='recording' && <button type="button" className={styles.voice_aux_button}
        onClick={voice.pause} title={text.pauseRecording.value} aria-label={text.pauseRecording.value}><span aria-hidden="true"><Icon iconId="pause-circle-outline" /></span></button>}
      {!delivery.hasAttempt && voice.phase==='paused' && <button type="button" className={styles.voice_aux_button}
        onClick={()=>{pausePlayback();voice.resume();}} title={text.resumeRecording.value} aria-label={text.resumeRecording.value}>
        <span aria-hidden="true"><Icon iconId="mic-outline" /></span></button>}
    </div>}
    <button type="button" className={`${styles.voice_record_button} ${active?styles.voice_main_active:''} ${active&&!locked?styles.voice_holding:''}`}
      disabled={disabled||pending||finishing} style={!locked?{transform:`translate(${drag.x}px,${drag.y}px)`}:undefined}
      aria-label={voice.phase==='requesting'?text.cancel.value:active?text.send.value:text.record.value} title={voice.phase==='requesting'?text.requesting.value:active?text.send.value:text.hold.value}
      onContextMenu={(event)=>event.preventDefault()}
      onPointerDown={(event)=>{
        if(event.button!==0||active||disabled||gesture.current)return;
        event.preventDefault();suppressClick.current=false;
        gesture.current={id:event.pointerId,x:event.clientX,y:event.clientY,started:performance.now(),locked:false,rtl:getComputedStyle(event.currentTarget).direction==='rtl'};
        event.currentTarget.setPointerCapture(event.pointerId);setLocked(false);pausePlayback();void voice.start();
      }}
      onPointerMove={(event)=>{
        const current=gesture.current;if(!current||current.id!==event.pointerId)return;
        const action=moveVoiceGesture(current,event.clientX,event.clientY);
        if(action==='cancel'){discard();suppressClick.current=true;}
        else if(action==='lock'){setLocked(true);setDrag({x:0,y:0});}
        else if(!current.locked)setDrag({x:Math.max(-70,Math.min(70,event.clientX-current.x)),y:Math.max(-50,Math.min(0,event.clientY-current.y))});
      }}
      onPointerUp={(event)=>{
        const current=gesture.current;if(!current||current.id!==event.pointerId)return;
        const action=endVoiceGesture(current,performance.now(),voice.phase==='requesting');
        gesture.current=null;suppressClick.current=true;setDrag({x:0,y:0});
        if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);
        if(action==='cancel')discard();else if(action==='locked')setLocked(true);else void finish();
      }}
      onPointerCancel={(event)=>cancelPointer(event.pointerId)}
      onLostPointerCapture={(event)=>cancelPointer(event.pointerId)}
      onClick={(event)=>{
        if(suppressClick.current){suppressClick.current=false;return;}
        if(!active){setLocked(true);pausePlayback();void voice.start();}
        else if(delivery.phase==='error'){
          void finish(true);
        }else if(voice.phase==='requesting')discard();else if(event.detail===0||locked||preview)void finish();
      }}>
      <span aria-hidden="true"><Icon iconId={active&&(locked||preview)?'paper-plane-outline':'mic-outline'}/></span>
    </button>
    {active&&!locked&&voice.phase==='recording' && <span className={styles.voice_lock_hint} aria-hidden="true">↑</span>}
    {voice.error && <p role="alert" className={styles.voice_inline_error}>{voice.error==='microphone'?text.microphone.value:voice.error==='unsupported'?text.unsupported.value:voice.error==='size'?text.tooLarge.value:text.failed.value}</p>}
  </div>;
}
