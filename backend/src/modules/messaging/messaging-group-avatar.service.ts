import { Injectable } from '@nestjs/common';
import sharp from 'sharp';
import { AttachmentStorage } from './attachment-storage';
import { MessagingAccessService, missingConversation } from './messaging-access.service';

@Injectable()
export class MessagingGroupAvatarService {
  constructor(private readonly storage:AttachmentStorage,private readonly access:MessagingAccessService) {}
  async validate(upload:string):Promise<Buffer> {
    const file=await this.storage.open(upload);
    try {
      if((await file.stat()).size>20*1024*1024)throw missingConversation();
      const input=sharp(await file.readFile(),{limitInputPixels:16_000_000,failOn:'warning'});
      const metadata=await input.metadata();
      if(!['png','jpeg','webp'].includes(metadata.format??'')||(metadata.pages??1)!==1)throw missingConversation();
      return await input.resize({width:512,height:512,fit:'inside',withoutEnlargement:true}).webp({quality:85}).timeout({seconds:5}).toBuffer();
    } finally {await file.close();}
  }
  async read(actor:string,id:string) {
    const group=await this.access.require(actor,id);
    if(group.kind!=='group'||!group.avatarUploadId)throw missingConversation();
    const image=await this.validate(group.avatarUploadId);
    const current=await this.access.require(actor,id);
    if(current.avatarUploadId!==group.avatarUploadId)throw missingConversation();
    return image;
  }
}
