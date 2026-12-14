<script>
 import {onMount} from 'svelte';
 import {goto} from '$app/navigation';
 import {api,loadWorkspace} from '$lib/client.js';
 let mode='login',username='',email='',password='',recovery='',issued='',error='',notice='',busy=false,next='workspace';
 onMount(async()=>{try{if((await loadWorkspace()).user)goto('/workspace')}catch(e){error=e.message}});
 function switchMode(m){mode=m;error='';notice='';password='';recovery=''}
 async function submit(){
 busy=true;error='';notice='';
 try{const result=await api(mode,{username,email,password,recovery});
 if(mode==='login'){await goto('/workspace')}
 else if(mode==='register'){issued=result.recovery;next='workspace'}
 else if(mode==='resetPassword'){issued=result.recovery;next='login'}
 else {notice='Your username is: '+result.username;recovery=''}
 }catch(e){error=e.message}finally{busy=false}
 }
 async function proceed(){issued='';if(next==='workspace')await goto('/workspace');else switchMode('login')}
</script>
<svelte:head><title>Orchas · Agent orchestration</title><meta name="description" content="Your agents, connected." /></svelte:head>
<div class="landing">
 <section class="landing-art">
  <div class="brand"><span class="mark">◉</span> Orchas <small> / orchestration</small></div>
  <div class="hero-copy"><span class="eyebrow">INTELLIGENCE, CONNECTED</span><h1>Build your<br/>agent universe.</h1><p>Design, connect and operate your AI agents in one visual workspace.</p></div>
  <svg class="hero-network" viewBox="0 0 560 390" aria-hidden="true">
   <defs><radialGradient id="glow"><stop stop-color="#49e0bd" stop-opacity=".23"/><stop offset="1" stop-color="#49e0bd" stop-opacity="0"/></radialGradient></defs>
   <circle cx="280" cy="190" r="180" fill="url(#glow)"/>
   <g stroke="#315b68" fill="none"><circle cx="280" cy="190" r="118" stroke-dasharray="4 7"/><circle cx="280" cy="190" r="168" stroke-dasharray="2 8"/><path d="M280 190L92 72M280 190L470 74M280 190L90 305M280 190L465 300M92 72L470 74M90 305L465 300"/></g>
   <g fill="#122b37" stroke="#4f9d9c" stroke-width="1.5"><circle cx="92" cy="72" r="26"/><circle cx="470" cy="74" r="26"/><circle cx="90" cy="305" r="26"/><circle cx="465" cy="300" r="26"/><circle cx="280" cy="190" r="45" fill="#193d43" stroke="#67e5c4" stroke-width="2"/></g>
   <g fill="#8af6d9" font-size="20" text-anchor="middle"><text x="92" y="79">✦</text><text x="470" y="81">◈</text><text x="90" y="312">⌘</text><text x="465" y="307">◎</text><text x="280" y="198" font-size="32">◉</text></g>
  </svg>
  <footer>01 / YOUR CONTROL PLANE <span>● PRIVATE BY DESIGN</span></footer>
 </section>
 <main class="auth-area">
 <div class="auth-card">
 {#if issued}
 <span class="eyebrow">ACCOUNT RECOVERY</span><h2>Save your recovery code</h2><p>This code is shown only once. Store it securely to recover your username or reset your password.</p><code class="recovery">{issued}</code><button class="primary wide" on:click={proceed}>I've saved my code</button>
 {:else}
 <span class="eyebrow">ORCHAS WORKSPACE</span>
 <h2>{mode==='login'?'Welcome back':mode==='register'?'Create your account':mode==='recoverUsername'?'Find your username':'Reset your password'}</h2>
 <p>{mode==='login'?'Sign in to your orchestration workspace.':mode==='register'?'Your private agent universe starts here.':'Enter the recovery code saved when you set up your account.'}</p>
 <form on:submit|preventDefault={submit}>
 {#if mode==='login'||mode==='register'}<label>Username<input bind:value={username} required autocomplete="username" placeholder="Your username"/></label>{/if}
 {#if mode==='register'}<label>Email<input type="email" bind:value={email} required autocomplete="email" placeholder="you@example.com"/></label>{/if}
 {#if mode==='recoverUsername'||mode==='resetPassword'}<label>Recovery code<input bind:value={recovery} required autocomplete="off" placeholder="64-character recovery code"/></label>{/if}
 {#if mode!=='recoverUsername'}<label>{mode==='resetPassword'?'New password':'Password'}<input type="password" bind:value={password} required minlength={mode==='login'?1:12} autocomplete={mode==='login'?'current-password':'new-password'} placeholder={mode==='login'?'Your password':'At least 12 characters'}/></label>{/if}
 {#if error}<p class="error" role="alert">{error}</p>{/if}{#if notice}<p class="notice" role="status">{notice}</p>{/if}
 <button class="primary wide" disabled={busy}>{busy?'Working…':mode==='login'?'Sign in →':mode==='register'?'Create account →':mode==='recoverUsername'?'Recover username':'Reset password'}</button>
 </form>
 {#if mode==='login'}<div class="auth-links"><button on:click={()=>switchMode('recoverUsername')}>Forgot username?</button><button on:click={()=>switchMode('resetPassword')}>Forgot password?</button></div><div class="auth-bottom">New to Orchas? <button on:click={()=>switchMode('register')}>Create an account</button></div>
 {:else}<div class="auth-bottom"><button on:click={()=>switchMode('login')}>← Return to sign in</button></div>{/if}
 {/if}
 </div>
 <div class="auth-foot">ORCHAS / SECURE WORKSPACE</div>
 </main>
</div>