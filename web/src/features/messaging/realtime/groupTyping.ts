export function activeGroupTypist<T extends {conversationId:string;typing:boolean}>(items:Iterable<T>,conversation:string):T|undefined {
  return [...items].find(item=>item.conversationId===conversation&&item.typing);
}
