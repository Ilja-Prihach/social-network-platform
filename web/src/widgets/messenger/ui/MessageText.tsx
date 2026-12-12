import { Fragment } from 'react';
import { messageLinks } from '@/entities/message';

export function MessageText({ text }: { text: string }) {
  return <>{messageLinks(text).map((part,index) => part.href ? <a key={index} href={part.href} target="_blank" rel="noopener noreferrer" style={{color:'inherit',textDecoration:'underline',overflowWrap:'anywhere'}}>{part.text}</a> : <Fragment key={index}>{part.text}</Fragment>)}</>;
}
