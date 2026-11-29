import http from 'node:http';
import type { AddressInfo } from 'node:net';

/** Tiruan alur login Concur -> Azure SSO -> Microsoft (Entra ID). Hanya untuk tes lokal. */
export interface MockLogin {
  url: string;
  close: () => Promise<void>;
}

export const MOCK_PASSWORD = 'benar';
export const MOCK_CODE = '123456';
export const MOCK_NUMBER = '42';

const page = (body: string, script = '') =>
  `<!doctype html><html><body>${body}<script>${script}</script></body></html>`;

const go = (to: string) => `location.href='${to}'`;
const ms = (inner: string, script = '') => page(inner, script);

export function startMockLogin(mfa: 'number' | 'code'): Promise<MockLogin> {
  const server = http.createServer((req, res) => {
    const path = (req.url ?? '/').split('?')[0];
    const send = (html: string, status = 200) => {
      res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
    };
    const query = new URL(req.url ?? '/', 'http://x').searchParams;

    switch (path) {
      case '/':
        return send(page(
          `<h1>Sign In</h1><input aria-label="Username, verified email address, or SSO code" id="u"/>
           <button id="next">Next</button><label><input type="checkbox" aria-label="Remember me"/> Remember me</label>`,
          `const go=()=>{${go('/hrd')}};document.getElementById('next').onclick=go;
           document.getElementById('u').onkeydown=(e)=>{if(e.key==='Enter')go()}`));
      case '/hrd': // banner cookie menutupi tombol sampai "Understood" diklik
        return send(page(
          `<div id="cookie" style="position:fixed;inset:0;background:#fff;z-index:9"><button id="ok">Understood</button></div>
           <p>Sign in with:</p><button id="sso">Azure SSO</button><button>SAP Concur Password</button>`,
          `document.getElementById('ok').onclick=()=>document.getElementById('cookie').remove();
           document.getElementById('sso').onclick=()=>{${go('/ms/email')}}`));
      case '/ms/email':
        return send(ms(
          `<h1>Sign in</h1><input name="loginfmt"/><button id="idSIButton9">Next</button>`,
          `document.getElementById('idSIButton9').onclick=()=>{${go('/ms/password')}}`));
      case '/ms/password':
        return send(ms(
          `<h1>Enter password</h1><input name="passwd" type="password"/><div id="passwordError" hidden>Your account or password is incorrect.</div>
           <button id="idSIButton9">Sign in</button>`,
          `const b=document.getElementById('idSIButton9');
           b.onclick=async()=>{const v=document.querySelector('[name=passwd]').value;
             const ok=(await (await fetch('/ms/check-password?v='+encodeURIComponent(v))).json()).ok;
             if(ok){${go('/ms/mfa')}}else{document.getElementById('passwordError').hidden=false}}`));
      case '/ms/check-password':
        return send(JSON.stringify({ ok: query.get('v') === MOCK_PASSWORD }));
      case '/ms/mfa':
        if (mfa === 'number') {
          return send(ms(
            `<h1>Approve sign in request</h1><div id="idRichContext_DisplaySign">${MOCK_NUMBER}</div>`,
            `setTimeout(()=>{${go('/ms/kmsi')}},2500)`));
        }
        return send(ms(
          `<h1>Enter code</h1><input name="otc"/><div id="idSpan_SAOTCC_Error_OTC" hidden>You didn't enter the expected verification code.</div>
           <button id="idSubmit_SAOTCC_Continue">Verify</button>`,
          `document.getElementById('idSubmit_SAOTCC_Continue').onclick=async()=>{
             const v=document.querySelector('[name=otc]').value;
             const ok=(await (await fetch('/ms/check-code?v='+v)).json()).ok;
             if(ok){${go('/ms/kmsi')}}else{document.getElementById('idSpan_SAOTCC_Error_OTC').hidden=false}}`));
      case '/ms/check-code':
        return send(JSON.stringify({ ok: query.get('v') === MOCK_CODE }));
      case '/ms/kmsi':
        return send(ms(
          `<h1>Stay signed in?</h1><button id="idBtn_Back">No</button><button id="idSIButton9">Yes</button>`,
          `document.getElementById('idSIButton9').onclick=()=>{${go('/home')}}`));
      case '/home':
        return send(page('<h2>Expense Reports (0)</h2>'));
      default:
        return send('not found', 404);
    }
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      resolve({
        url: `http://127.0.0.1:${port}/`,
        close: () => new Promise<void>((r) => server.close(() => r())),
      });
    });
  });
}
