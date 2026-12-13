'use client';
import { useDictionary,useLocale } from 'next-intlayer';
import { useMe } from '@/features/auth/model/useMe';
import { usePushNotifications } from '@/features/push-notifications';
import { pushContent } from '@/entities/push-notification';
import gateContent from '@/entities/user/profile-unavailable.content';
import { ProfileLoadError } from '@/entities/user/ui/ProfileUnavailable';
import { Button } from '@/shared/ui/Button';
import styles from './NotificationSettingsPage.module.scss';
export function NotificationSettingsPage(){
  const {data:me,isError}=useMe(),gate=useDictionary(gateContent),text=useDictionary(pushContent);
  if(isError)return <ProfileLoadError/>;
  if(me===undefined)return <p role="status">{text.loading.value}</p>;
  if(!me)return <Button href="/sign-in">{gate.signIn}</Button>;
  return <Settings key={me.userId} actor={me.userId}/>;
}
function Settings({actor}:{actor:string}){
  const text=useDictionary(pushContent),{locale}=useLocale();
  const {query,pending,error,enable,disable,preview,permission}=usePushNotifications(actor,locale),data=query.data;
  if(query.isPending)return <p role="status">{text.loading.value}</p>;
  if(query.isError||!data)return <div role="alert"><p>{text.failed.value}</p><Button variant="outline" onClick={()=>void query.refetch()}>{text.retry.value}</Button></div>;
  const active=data.device.enabled&&permission==='granted';
  const unavailable=!data.supported?text.unsupported.value:!data.configuration.available?text.unavailable.value:permission==='denied'?text.denied.value:null;
  return <section className={styles.page} aria-labelledby="push-title">
    <header><h1 id="push-title">{text.title.value}</h1><p>{text.description.value}</p></header>
    <section className={styles.card} aria-labelledby="push-device-title">
      <div className={styles.row}><h2 id="push-device-title">{text.device.value}</h2><span className={active?styles.active:styles.inactive}>{active?text.enabled.value:text.disabled.value}</span></div>
      {unavailable&&<p id="push-availability" role="status">{unavailable}</p>}
      <Button variant={data.device.enabled?'outline':'primary'} disabled={pending||(!data.device.enabled&&!!unavailable)} aria-describedby={unavailable?'push-availability':undefined} onClick={data.device.enabled?disable:enable}>
        {pending?text.saving.value:data.device.enabled?text.disable.value:text.enable.value}
      </Button>
    </section>
    <section className={styles.card}>
      <label className={styles.preview}><input type="checkbox" checked={data.prefs.showPreview} disabled={pending} aria-describedby="push-preview-help" onChange={event=>preview(event.target.checked)}/><span>{text.preview.value}</span></label>
      <p id="push-preview-help">{text.previewHelp.value}</p>
    </section>
    {error&&<div className={styles.error} role="alert"><p>{text.failed.value}</p><Button variant="outline" disabled={pending} onClick={()=>void query.refetch()}>{text.retry.value}</Button></div>}
  </section>;
}
