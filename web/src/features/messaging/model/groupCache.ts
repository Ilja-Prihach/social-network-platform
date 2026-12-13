import type { QueryClient,QueryKey } from '@tanstack/react-query';
export const isGroupPrivateCache=(key:QueryKey,actor:string,id:string)=>key[0]==='messaging'&&key[1]===actor&&
  (key[2]==='search'||(['history','context','reply-preview','pins','link-preview','group-members','readers'].includes(String(key[2]))&&key[3]===id));
export async function revokeGroupCache(client:QueryClient,actor:string,id:string){
  const filter={predicate:(query:{queryKey:QueryKey})=>isGroupPrivateCache(query.queryKey,actor,id)};
  await client.cancelQueries(filter);
  client.removeQueries(filter);
}
