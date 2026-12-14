import {unseal} from './security.js';
export const providers=['openai','anthropic','gemini','huggingface','custom'];
const urls={openai:'https://api.openai.com/v1/chat/completions',anthropic:'https://api.anthropic.com/v1/messages',gemini:'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',huggingface:'https://router.huggingface.co/v1/chat/completions'};
export async function invoke(agent,messages,key){
 if(!providers.includes(agent.provider)||!agent.model)throw new Error('Attach an LLM provider and model first.');
 const url=agent.provider==='custom'?process.env.ORCHAS_CUSTOM_ENDPOINT:urls[agent.provider];
 if(!url)throw new Error('Custom endpoint must be configured by the server operator.');
 const secret=agent.secret?unseal(agent.secret,key):'';
 if(!secret&&agent.provider!=='custom')throw new Error('Attach an API key first.');
 const anthropic=agent.provider==='anthropic';
 const headers={'Content-Type':'application/json',...(anthropic?{'x-api-key':secret,'anthropic-version':'2023-06-01'}:secret?{Authorization:'Bearer '+secret}:{})};
 const body=anthropic?{model:agent.model,system:agent.prompt||'You are a helpful agent.',messages,max_tokens:2048}:{model:agent.model,messages:[{role:'system',content:agent.prompt||'You are a helpful agent.'},...messages],max_tokens:2048};
 const res=await fetch(url,{method:'POST',headers,body:JSON.stringify(body),signal:AbortSignal.timeout(60000),redirect:'error'});
 if(!res.ok)throw new Error('Model provider returned HTTP '+res.status+'. Check your model and key.');
 const data=await res.json();
 const answer=anthropic?data.content?.filter(c=>c.type==='text').map(c=>c.text).join('\n'):data.choices?.[0]?.message?.content;
 if(typeof answer!=='string'||!answer.trim())throw new Error('Provider returned no text.');
 return answer;
}
