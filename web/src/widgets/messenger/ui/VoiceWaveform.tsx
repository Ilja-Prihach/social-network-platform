import styles from './Messenger.module.scss';
export function VoiceWaveform({ values, progress = 0 }: { values?: number[] | null; progress?: number }) {
  const bars=values?.slice(0,64) ?? [];
  return <svg className={styles.voice_waveform} viewBox="0 0 256 32" preserveAspectRatio="none" aria-hidden="true">
    {bars.length ? bars.map((value,index)=>{
      const height=2+Math.min(1000,Math.max(0,value))*0.028;
      return <rect key={index} x={index*256/bars.length} y={(32-height)/2}
        width={Math.max(1,256/bars.length-1.5)} height={height} rx={1}
        className={index/bars.length<progress?styles.voice_wave_played:styles.voice_wave_pending} />;
    }) : <path d="M0 16H256" className={styles.voice_wave_empty} />}
  </svg>;
}
