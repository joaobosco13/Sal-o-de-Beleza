import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged
} from 'firebase/auth';
import {
  getFirestore,
  collection,
  doc,
  query,
  where,
  onSnapshot
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write'
};

function handleFirestoreError(error, operationType, path) {
  const u = auth.currentUser;
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: u?.uid || null,
      email: u?.email || null,
      emailVerified: u?.emailVerified ?? null,
      isAnonymous: u?.isAnonymous ?? null,
      tenantId: u?.tenantId || null,
      providerInfo:
        u?.providerData?.map((p) => ({
          providerId: p.providerId,
          email: p.email
        })) || []
    }
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  return errInfo;
}

function getStandaloneUrl() {
  const u = new URL(window.location.href);
  if (u.hostname === '127.0.0.1') {
    u.hostname = 'localhost';
  }
  return u.toString();
}

function normalizeLocalhostGuard() {
  const standaloneUrl = new URL(window.location.href);
  if (standaloneUrl.hostname === '127.0.0.1') {
    standaloneUrl.hostname = 'localhost';
    window.location.replace(standaloneUrl.toString());
    return true;
  }
  return false;
}

function isEmbeddedIframe() {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function isInAppBrowser() {
  const ua = navigator.userAgent || '';
  return /(Instagram|FBAN|FBAV|FB_IAB|Line\/|WhatsApp|WebView|; wv\))/i.test(ua);
}

async function signInWithGoogle() {
  if (normalizeLocalhostGuard()) {
    return { redirected: true };
  }
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    const result = await signInWithPopup(auth, provider);
    return { user: result.user };
  } catch (err) {
    const code = err?.code || '';
    const popupFallbackCodes = [
      'auth/popup-blocked',
      'auth/popup-closed-by-user',
      'auth/cancelled-popup-request',
      'auth/unauthorized-domain',
      'auth/operation-not-supported-in-this-environment'
    ];
    if (popupFallbackCodes.includes(code) || isEmbeddedIframe() || isInAppBrowser()) {
      const wrapped = new Error(
        isInAppBrowser()
          ? 'O navegador interno do aplicativo bloqueia o login do Google. Toque no menu (⋮) e escolha "Abrir no Chrome / Safari".'
          : code === 'auth/unauthorized-domain'
            ? `O domínio atual (${window.location.hostname || window.location.origin}) não está autorizado para login com Google. Abra pelo link oficial (joaobosco13.github.io/Sal-o-de-Beleza/) ou envie esse domínio para liberação.`
            : 'Não foi possível abrir o pop-up de login aqui. Abra a página diretamente no navegador do celular para entrar com o Google.'
      );
      wrapped.code = code;
      wrapped.needsStandaloneBrowser = true;
      wrapped.standaloneUrl = getStandaloneUrl();
      throw wrapped;
    }
    throw err;
  }
}

async function signOutUser() {
  await signOut(auth);
}

async function getIdToken(forceRefresh = false) {
  if (!auth.currentUser) return '';
  return auth.currentUser.getIdToken(forceRefresh);
}

function subscribeMyAppointments(uid, onData, onError) {
  if (!uid) return () => {};
  const q = query(collection(db, 'appointments'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (b.date + b.start_time).localeCompare(a.date + a.start_time));
      onData(list);
    },
    (err) => {
      const info = handleFirestoreError(err, OperationType.LIST, 'appointments');
      if (onError) onError(info);
    }
  );
}

function subscribeTvBoard(onUpdate, onError) {
  let latestSettings = null;
  let latestEntries = null;

  const emit = () => {
    if (latestSettings !== null && latestEntries !== null) {
      onUpdate({ settings: latestSettings, entries: latestEntries });
    }
  };

  const unsubSettings = onSnapshot(
    doc(db, 'settings', 'public'),
    (snap) => {
      latestSettings = snap.exists() ? snap.data() : {};
      emit();
    },
    (err) => {
      const info = handleFirestoreError(err, OperationType.GET, 'settings/public');
      if (onError) onError(info);
    }
  );

  const unsubEntries = onSnapshot(
    collection(db, 'tv_entries'),
    (snap) => {
      latestEntries = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      emit();
    },
    (err) => {
      const info = handleFirestoreError(err, OperationType.LIST, 'tv_entries');
      if (onError) onError(info);
    }
  );

  return () => {
    unsubSettings();
    unsubEntries();
  };
}

// Run localhost normalization guard on load
normalizeLocalhostGuard();

window.JosyFirebase = {
  auth,
  db,
  OperationType,
  handleFirestoreError,
  getStandaloneUrl,
  isEmbeddedIframe,
  isInAppBrowser,
  signInWithGoogle,
  signOutUser,
  getIdToken,
  onAuthStateChanged: (cb) => onAuthStateChanged(auth, cb),
  subscribeMyAppointments,
  subscribeTvBoard
};
