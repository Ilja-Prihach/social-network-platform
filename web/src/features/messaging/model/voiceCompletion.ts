export interface VoiceOperation { current: number }
export async function completeVoiceOperation(
  operation: VoiceOperation,
  run: (isCurrent: () => boolean) => Promise<boolean>,
  accepted: () => void,
  settled: () => void,
) {
  const token=++operation.current;
  const isCurrent=()=>operation.current===token;
  try {
    if(await run(isCurrent) && isCurrent()) accepted();
  } finally { if(isCurrent()) settled(); }
}
