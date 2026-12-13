'use client';
import {useEffect,useId,useRef,type ReactNode} from 'react';
import styles from './Messenger.module.scss';
export function MessageDialog({title,closeLabel,onClose,busy=false,children,className=''}:{title:string;closeLabel:string;onClose:()=>void;busy?:boolean;children:ReactNode;className?:string}){
 const dialog=useRef<HTMLDialogElement>(null),id=useId();
 useEffect(()=>{const node=dialog.current;if(node&&!node.open)node.showModal();return()=>node?.close();},[]);
 return <dialog ref={dialog} className={`${styles.message_dialog} ${className}`} aria-labelledby={id} onKeyDown={event=>{if(event.key==='Escape'){event.preventDefault();if(!busy)onClose();}}} onCancel={event=>{event.preventDefault();if(!busy)onClose();}} onClick={event=>{if(event.target===event.currentTarget&&!busy)onClose();}}>
  <header className={styles.dialog_heading}><h2 id={id}>{title}</h2><button className={styles.message_action} type="button" disabled={busy} onClick={onClose} aria-label={closeLabel}>×</button></header>
  {children}
 </dialog>;
}
