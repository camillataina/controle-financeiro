import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import firebase from 'firebase/compat/app';
import 'firebase/compat/auth';

const firebaseConfig = {
  apiKey: 'AIzaSyDefHFdhmKeOCqhYr8iiXJzkSclMclm8fE',
  authDomain: 'controle-camilla.firebaseapp.com',
  projectId: 'controle-camilla',
  storageBucket: 'controle-camilla.firebasestorage.app',
  messagingSenderId: '930774295000',
  appId: '1:930774295000:web:b04628d473319f559052ad',
  measurementId: 'G-Q9P7Z5NWQL'
};

if (!firebase.apps.length) firebase.initializeApp(firebaseConfig);

const auth = firebase.auth();
const emailActionSettings = {url:window.location.origin, handleCodeInApp:false};
const isPublicShare = new URLSearchParams(window.location.search).has('extrato');
const firestoreReady = import('firebase/compat/firestore')
  .then(() => { window._db = firebase.firestore(); });
const chartReady = isPublicShare
  ? Promise.resolve()
  : import('chart.js/auto').then(({default: Chart}) => { window.Chart = Chart; });
window.firebase = firebase;
window._auth = auth;
window.doLogout = () => auth.signOut();

let signupInProgress = false;

let deferredInstallPrompt = null;
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  deferredInstallPrompt = event;
  const installButton = document.getElementById('install-app');
  if (installButton) installButton.style.display = 'inline-flex';
});
window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  const installButton = document.getElementById('install-app');
  if (installButton) installButton.style.display = 'none';
});
window.installApp = async () => {
  if (!deferredInstallPrompt) return;
  try {
    await deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    const installButton = document.getElementById('install-app');
    if (installButton) installButton.style.display = 'none';
  } catch (error) {
    console.error('Falha ao iniciar a instalação do app:', error);
    alert('Não foi possível iniciar a instalação. Use o menu do navegador para adicionar o app.');
  }
};

const authErrors = {
  'auth/email-already-in-use': 'Este e-mail já possui uma conta.',
  'auth/invalid-credential': 'E-mail ou senha incorretos.',
  'auth/invalid-email': 'Informe um e-mail válido.',
  'auth/operation-not-allowed': 'O cadastro por e-mail ainda não está ativado no Firebase.',
  'auth/too-many-requests': 'Muitas tentativas. Aguarde e tente novamente.',
  'auth/weak-password': 'A senha precisa ter pelo menos 6 caracteres.',
  'auth/wrong-password': 'E-mail ou senha incorretos.',
  'auth/user-not-found': 'E-mail ou senha incorretos.'
};

function shouldHandleAuthState(user, currentUser, isSignupInProgress) {
  return !isSignupInProgress && (user?.uid || null) === (currentUser?.uid || null);
}

function AuthScreen({notice, setNotice, onVerificationRequired}) {
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    if (mode === 'signup') signupInProgress = true;
    try {
      if (mode === 'signup') {
        const credential = await auth.createUserWithEmailAndPassword(email.trim(), password);
        setPassword('');
        try {
          await credential.user.sendEmailVerification(emailActionSettings);
        } catch (verificationError) {
          onVerificationRequired(
            credential.user.email || email.trim(),
            authErrors[verificationError.code] || 'A conta foi criada, mas não foi possível enviar o link. Use Reenviar link para tentar novamente.'
          );
          return;
        }
        onVerificationRequired(
          credential.user.email || email.trim(),
          'Enviamos o link de confirmação para seu e-mail. Verifique também a pasta de spam.'
        );
      } else {
        const credential = await auth.signInWithEmailAndPassword(email.trim(), password);
        if (!credential.user.emailVerified) {
          setNotice('Seu e-mail ainda não foi confirmado. Use Reenviar link para receber uma nova mensagem.');
        }
      }
    } catch (authError) {
      setError(authErrors[authError.code] || 'Não foi possível acessar. Verifique os dados e tente novamente.');
    } finally {
      if (mode === 'signup') signupInProgress = false;
      setBusy(false);
    }
  }

  async function sendPasswordReset() {
    setError('');
    setNotice('');
    if (!email.trim()) {
      setError('Informe seu e-mail para receber o link de redefinição.');
      return;
    }
    setBusy(true);
    try {
      await auth.sendPasswordResetEmail(email.trim(), emailActionSettings);
      setNotice('Se houver uma conta com esse e-mail, enviaremos as instruções de redefinição.');
    } catch (authError) {
      setError(authErrors[authError.code] || 'Não foi possível enviar as instruções. Tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-box">
      <div style={{fontSize:'2rem', marginBottom:'.5rem'}}>💜</div>
      <h1>Controle Financeiro</h1>
      <p>{mode === 'signup' ? 'Crie sua conta para organizar seus dados' : 'Entre para acessar seus dados'}</p>
      <form onSubmit={submit}>
        <input
          type="email"
          value={email}
          onChange={event => setEmail(event.target.value)}
          placeholder="seu@email.com"
          autoComplete="email"
          required
        />
        <input
          type="password"
          value={password}
          onChange={event => setPassword(event.target.value)}
          placeholder="Senha (mínimo 6 caracteres)"
          autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
          minLength={6}
          required
        />
        <button className="btn-login" type="submit" disabled={busy}>
          {busy ? 'Aguarde…' : mode === 'signup' ? 'Criar conta' : 'Entrar'}
        </button>
      </form>
      <div className="login-err" role="alert">{error}</div>
      {notice && <p className="auth-notice" role="status">{notice}</p>}
      {mode === 'login' && (
        <button type="button" className="text-button" onClick={sendPasswordReset} disabled={busy}>
          Esqueci minha senha
        </button>
      )}
      <button
        type="button"
        onClick={() => { setError(''); setNotice(''); setMode(mode === 'signup' ? 'login' : 'signup'); }}
        style={{background:'none',border:0,color:'var(--purple)',cursor:'pointer',fontSize:'.85rem',marginTop:'.75rem'}}
      >
        {mode === 'signup' ? 'Já tenho uma conta — entrar' : 'Novo por aqui? Criar conta'}
      </button>
    </div>
  );
}

function App() {
  const [status, setStatus] = useState('checking');
  const [loadError, setLoadError] = useState('');
  const [verificationEmail, setVerificationEmail] = useState('');
  const [authNotice, setAuthNotice] = useState('');
  const [verificationBusy, setVerificationBusy] = useState(false);

  useEffect(() => {
    if (import.meta.env.PROD && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/service-worker.js')
        .catch(error => console.error('Falha ao registrar o app instalável:', error));
    }

    const loginScreen = document.getElementById('login-screen');
    const app = document.getElementById('app');
    const extratoView = document.getElementById('extrato-view');
    const isPublicShare = new URLSearchParams(window.location.search).has('extrato');
    let authRevision = 0;

    if (isPublicShare) {
      loginScreen.style.display = 'none';
      app.style.display = 'none';
      extratoView.style.display = 'block';
      firestoreReady.then(() => {
        if (typeof window.checkExtratoParam === 'function') window.checkExtratoParam();
      }).catch(error => {
        console.error('Falha ao carregar o extrato compartilhado:', error);
        extratoView.textContent = 'Não foi possível carregar o extrato. Atualize a página e tente novamente.';
      });
      return undefined;
    }

    const unsubscribe = auth.onAuthStateChanged(async user => {
      if (!shouldHandleAuthState(user, auth.currentUser, signupInProgress)) return;
      const revision = ++authRevision;
      if (user) {
        if (!user.emailVerified) {
          window.clearUserSession();
          loginScreen.style.display = 'flex';
          app.style.display = 'none';
          setVerificationEmail(user.email || '');
          setStatus('unverified');
          return;
        }
        setStatus('loading');
        setLoadError('');
        setAuthNotice('');
        setVerificationEmail('');
        document.title = '⏳ Controle Financeiro';
        loginScreen.style.display = 'flex';
        app.style.display = 'none';
        window.prepareUserSession(user);
        try {
          await Promise.all([chartReady, firestoreReady]);
          const loaded = await window.loadData(user.uid);
          if (revision !== authRevision || auth.currentUser?.uid !== user.uid) return;
          if (!loaded) throw new Error('Os dados não foram carregados.');
          app.style.display = 'block';
          loginScreen.style.display = 'none';
          document.title = '💜 Controle Financeiro';
          setStatus('ready');
        } catch (error) {
          if (revision !== authRevision) return;
          loginScreen.style.display = 'flex';
          document.title = '⚠️ Erro | Controle Financeiro';
          setLoadError(error.message);
          setStatus('error');
        }
      } else {
        window.clearUserSession();
        loginScreen.style.display = 'flex';
        app.style.display = 'none';
        document.title = '💜 Controle Financeiro';
        setStatus('signed-out');
      }
    });

    return unsubscribe;
  }, []);

  async function resendVerification() {
    if (verificationBusy) return;
    const user = auth.currentUser;
    if (!user) {
      setStatus('signed-out');
      return;
    }
    setVerificationBusy(true);
    try {
      await user.sendEmailVerification(emailActionSettings);
      setAuthNotice('Enviamos outro link. Verifique também a pasta de spam.');
    } catch (error) {
      setAuthNotice(authErrors[error.code] || 'Não foi possível enviar o link. Tente novamente.');
    } finally {
      setVerificationBusy(false);
    }
  }

  async function checkVerification() {
    if (verificationBusy) return;
    const user = auth.currentUser;
    if (!user) {
      setStatus('signed-out');
      return;
    }
    setVerificationBusy(true);
    try {
      await user.reload();
      if (auth.currentUser?.emailVerified) {
        setAuthNotice('E-mail confirmado. Entre novamente para continuar.');
        await auth.signOut();
      } else {
        setAuthNotice('Ainda não encontramos a confirmação. Abra o link enviado ao seu e-mail e tente novamente.');
      }
    } catch (error) {
      setAuthNotice(authErrors[error.code] || 'Não foi possível verificar agora. Tente novamente.');
    } finally {
      setVerificationBusy(false);
    }
  }

  if (new URLSearchParams(window.location.search).has('extrato')) return null;
  if (status === 'signed-out') {
    return (
      <AuthScreen
        notice={authNotice}
        setNotice={setAuthNotice}
        onVerificationRequired={(email, notice) => {
          setVerificationEmail(email);
          setAuthNotice(notice);
          setStatus('unverified');
        }}
      />
    );
  }
  if (status === 'unverified') {
    return (
      <div className="login-box">
        <h1>Confirme seu e-mail</h1>
        <p>Sua conta precisa ser confirmada. Confira a mensagem enviada para <strong>{verificationEmail}</strong> e também a pasta de spam. Se o link não funcionar ou não chegar, solicite outro abaixo.</p>
        {authNotice && <p className="auth-notice" role="status">{authNotice}</p>}
        <button className="btn-login" onClick={checkVerification} disabled={verificationBusy}>Já confirmei meu e-mail</button>
        <button className="text-button" onClick={resendVerification} disabled={verificationBusy}>Reenviar link</button>
        <button className="text-button" onClick={() => auth.signOut()} disabled={verificationBusy}>Voltar para entrar</button>
      </div>
    );
  }
  if (status === 'error') {
    return (
      <div className="login-box">
        <h1>Não foi possível carregar seus dados</h1>
        <p>{loadError}</p>
        <button className="btn-login" onClick={() => window.location.reload()}>
          Recarregar a página para tentar novamente
        </button>
      </div>
    );
  }
  return (
    <div className="login-box" role="status">
      <div className="loading-spinner" aria-hidden="true" />
      <h1>Controle Financeiro</h1>
      <p>{status === 'checking' ? 'Verificando seu acesso…' : 'Carregando seus dados…'}</p>
    </div>
  );
}

createRoot(document.getElementById('login-screen')).render(<App />);
