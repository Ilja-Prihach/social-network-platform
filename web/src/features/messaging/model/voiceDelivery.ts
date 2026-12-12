import type { VoiceDraft } from './voiceRecording';
export interface VoiceAttempt extends VoiceDraft {
  uploadId: string; messageId: string; replyToId?: string; uploaded: boolean;
}
export interface VoiceDeliveryState {
  phase: 'idle' | 'uploading' | 'sending' | 'error'; progress: number; error: unknown;
}
interface Ports {
  upload: (attempt: VoiceAttempt, signal: AbortSignal, progress: (value: number) => void) => Promise<unknown>;
  send: (attempt: VoiceAttempt) => Promise<unknown>;
  discard: (id: string) => Promise<unknown>;
  current: () => boolean;
  identity: () => string;
}
const empty = (): VoiceDeliveryState => ({phase:'idle',progress:0,error:null});
export class VoiceDelivery {
  state = empty();
  attempt: VoiceAttempt | null = null;
  private epoch = 0;
  private controller?: AbortController;
  private ports: Ports;
  private emit: (state: VoiceDeliveryState) => void;
  constructor(ports: Ports, emit: (state: VoiceDeliveryState) => void) { this.ports=ports; this.emit=emit; }
  private update(patch: Partial<VoiceDeliveryState>) { this.state={...this.state,...patch}; this.emit(this.state); }
  cancel(notify = true) {
    if (this.state.phase === 'sending' && notify) return false;
    this.epoch++;
    const pendingUpload = this.state.phase === 'uploading';
    this.controller?.abort(); this.controller=undefined;
    if (this.attempt && !pendingUpload && this.state.phase !== 'sending') void this.ports.discard(this.attempt.uploadId).catch(()=>{});
    this.attempt=null; this.state=empty(); if (notify) this.emit(this.state);
    return true;
  }
  start(draft: VoiceDraft, replyToId?: string) {
    if (!this.attempt) this.attempt={...draft,waveform:[...draft.waveform],uploadId:this.ports.identity(),messageId:this.ports.identity(),replyToId,uploaded:false};
    return this.retry();
  }
  async retry(): Promise<boolean> {
    const attempt=this.attempt;
    if (!attempt || ['uploading','sending'].includes(this.state.phase) || !this.ports.current()) return false;
    const epoch=this.epoch, controller=new AbortController(); this.controller=controller;
    try {
      if (!attempt.uploaded) {
        this.update({phase:'uploading',progress:0,error:null});
        await this.ports.upload(attempt,controller.signal,(progress)=>{
          if(epoch===this.epoch && this.ports.current()) this.update({progress});
        });
        if(epoch!==this.epoch || !this.ports.current()) return false;
        attempt.uploaded=true;
      }
      this.update({phase:'sending',progress:100,error:null});
      await this.ports.send(attempt);
      if(epoch!==this.epoch || !this.ports.current()) return false;
      this.attempt=null; this.update(empty()); return true;
    } catch (error) {
      if(epoch!==this.epoch || !this.ports.current()) return false;
      const failure=error as {status?:number;data?:{error?:{code?:string}}};
      if (failure.status===404 && (this.state.phase==='uploading' || failure.data?.error?.code==='ATTACHMENT_NOT_FOUND')) {
        attempt.uploadId=this.ports.identity(); attempt.uploaded=false;
      }
      this.update({phase:'error',error}); return false;
    } finally { if(this.controller===controller) this.controller=undefined; }
  }
}
