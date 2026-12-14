// Bounded, ordered execution: parallel workers share the initial input.
export async function executeSteps({agents,input,mode='sequential',invoke,onProgress=async()=>{}}){
 if(!['sequential','parallel'].includes(mode))throw new Error('Invalid execution mode.');
 if(!Array.isArray(agents)||!agents.length||agents.length>20)throw new Error('Expected 1–20 agents.');
 const output=new Array(agents.length);let failed=false;
 const step=async(i,content)=>{const a=agents[i];try{const value=await invoke(a,content);output[i]={agent:a.name,output:value};return value}catch(e){failed=true;output[i]={agent:a.name,error:e instanceof Error?e.message:'Agent execution failed'};return null}};
 if(mode==='sequential'){
   let content=input;
   for(let i=0;i<agents.length;i++){content=await step(i,content);await onProgress(output.filter(Boolean));if(failed)break}
 }else{
   // Four concurrent requests per run; persist each batch in configured order.
   for(let i=0;i<agents.length;i+=4){await Promise.all(agents.slice(i,i+4).map((_,j)=>step(i+j,input)));await onProgress(output.filter(Boolean))}
 }
 const results=output.filter(Boolean);
 return {status:failed?(mode==='parallel'&&results.some(r=>!r.error)?'partial':'failed'):'completed',output:results};
}
