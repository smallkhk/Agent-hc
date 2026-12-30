import {config} from '../config.js';
import {pool} from '../db.js';

async function discord(path,body){
  const response=await fetch(config.DISCORD_API_URL+path,{
    headers:{Authorization:'Bot '+config.DISCORD_TOKEN,'Content-Type':'application/json'},
    signal:AbortSignal.timeout(8000),method:body?'POST':'GET',body:JSON.stringify(body)
  });
  if(!response.ok) throw Error('Discord request failed');
  return response.json();
}
export async function invite(guild,player,token){
  const member=await discord('/guilds/'+guild+'/members/'+player);
  if(member.user.bot||member.user.id!==player) throw Error('Invalid member');
  const channel=await discord('/users/@me/channels',{recipient_id:player});
  await discord('/channels/'+channel.id+'/messages',{
    content:'Private Automatic Check · Open on a second device within 15 minutes. Participation is optional. Do not forward. '+new URL((process.env.CHECKS_PREVIEW==='1'?'/checks/':'/')+'check.html#'+token,config.PUBLIC_URL).href,
    flags:4,allowed_mentions:{parse:[]}
  });
}
export async function active(player){
  const [rows]=await pool.query("SELECT 1 FROM sessions WHERE discord_user_id=? AND status <> 'ended' LIMIT 1",[player]);
  return rows.length>0;
}
