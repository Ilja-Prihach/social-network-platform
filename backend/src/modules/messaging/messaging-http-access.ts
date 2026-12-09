import type {IncomingHttpHeaders} from 'node:http';
import {SessionsService} from '../identity/sessions.service';
import {assertSessionMutation,readSessionSecret,sessionCookieName} from '../identity/session-http';
import {PublicHttpError} from '../../shared/public-http-error';
import {messagingId} from './messaging.validation';
export type MessagingHttpRequest={headers:IncomingHttpHeaders};
export type MessagingHttpResponse={setHeader(name:string,value:string):void;status(code:number):void};
export async function messagingActor(sessions:SessionsService,origin:string|null,request:MessagingHttpRequest,response:MessagingHttpResponse,mutation=false):Promise<string>{
 response.setHeader('Cache-Control','no-store');response.setHeader('X-Content-Type-Options','nosniff');
 if(!origin)throw new PublicHttpError(503,'SESSION_UNAVAILABLE','Authentication is unavailable');
 const user=await sessions.me(readSessionSecret(request.headers.cookie,sessionCookieName(origin)));
 if(messagingId(request.headers['x-expected-viewer'])!==user.userId)throw new PublicHttpError(409,'VIEWER_MISMATCH','Reload your account');
 if(mutation)assertSessionMutation(request.headers,origin);
 return user.userId;
}
