import { createClient } from "@supabase/supabase-js";
import { authenticatePasswordLink, readPasswordLink } from "./auth-flow.js";
import { mountProducts } from "./products.js";
import { mountManagement } from "./management.js";

import { projectUrl, publishableKey } from "../supabase-config.js";
const passwordModeKey = "liga-admin-password-mode";
const byId = id => document.getElementById(id);
const authNotice = byId("auth-notice");
const panelNotice = byId("panel-notice");
const emailField = byId("account-email");
const callback = readPasswordLink(new URL(location.href));
if (callback) history.replaceState(history.state, "", location.pathname);

const supabase = createClient(projectUrl, publishableKey, {
  auth: { detectSessionInUrl: false, flowType: "implicit", storage: sessionStorage, storageKey: "liga-admin-auth" }
});
const showProducts = mountProducts(supabase);
const showManagement = mountManagement(supabase, section => {
  document.querySelector(`[data-section="${section}"]`).click();
});

function notice(target, message = "", tone = "neutral") {
  target.textContent = message;
  target.dataset.tone = tone;
  target.hidden = !message;
}

function show(view, focus = false) {
  byId("auth-loading").hidden = true;
  byId("auth-layout").hidden = view === "panel";
  byId("panel").hidden = view !== "panel";
  for (const id of ["login", "recovery", "password"]) byId(id).hidden = id !== view;
  if (focus) byId(view === "panel" ? "panel-title" : view + "-title").focus();
}

function rememberPasswordMode(session, mode) {
  sessionStorage.setItem(passwordModeKey, JSON.stringify({ userId: session.user.id, mode }));
}

function currentPasswordMode(session) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(passwordModeKey));
    return saved?.userId === session.user.id && ["invite", "recovery"].includes(saved.mode) ? saved.mode : null;
  } catch {
    return null;
  }
}

async function authorize(session) {
  const { data, error } = await supabase.rpc("liga_admin_session");
  if (error || data !== true) {
    if (!error) await supabase.auth.signOut({ scope: "local" });
    show("login");
    notice(authNotice, error
      ? "Não foi possível verificar o acesso ao painel. Tente novamente mais tarde."
      : "Esta conta não tem acesso administrativo à LIGA.", "error");
    return false;
  }
  emailField.textContent = session.user.email ?? "";
  const mode = currentPasswordMode(session);
  if (mode) byId("password-title").textContent = mode === "invite" ? "Ativar sua conta" : "Definir nova senha";
  show(mode ? "password" : "panel");
  if (!mode) document.querySelector("[data-section='overview']").click();
  return true;
}

function bindForm(id, label, action) {
  byId(id).addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const submit = event.submitter;
    if (submit.disabled) return;
    notice(authNotice);
    submit.disabled = true;
    submit.textContent = label;
    const original = submit.dataset.original;
    try {
      await action(new FormData(form), form);
    } catch {
      notice(authNotice, "A conexão falhou. Confira sua internet e tente novamente.", "error");
    } finally {
      submit.textContent = original;
      submit.disabled = false;
    }
  });
  const submit = byId(id).querySelector("[type=submit]");
  submit.dataset.original = submit.textContent;
}

bindForm("login-form", "Entrando…", async (data, form) => {
  const { data: result, error } = await supabase.auth.signInWithPassword({
    email: data.get("email").trim(), password: data.get("password")
  });
  form.elements.password.value = "";
  if (error || !result.session) {
    notice(authNotice, "Não foi possível entrar. Confira seu e-mail e sua senha.", "error");
    return;
  }
  await authorize(result.session);
});

bindForm("recovery-form", "Enviando…", async data => {
  const { error } = await supabase.auth.resetPasswordForEmail(data.get("email").trim(), {
    redirectTo: new URL("index.html", location.href).href
  });
  notice(authNotice, error && error.status !== 404
    ? "Não foi possível solicitar o link agora. Tente novamente em alguns minutos."
    : "Se o e-mail estiver cadastrado, você receberá um link para redefinir a senha.",
  error && error.status !== 404 ? "error" : "success");
});

bindForm("password-form", "Salvando…", async (data, form) => {
  if (data.get("password") !== data.get("confirm")) {
    notice(authNotice, "As senhas precisam ser iguais.", "error");
    return;
  }
  const { data: { session } } = await supabase.auth.getSession();
  if (!session || !currentPasswordMode(session)) {
    show("login");
    notice(authNotice, "O link não está mais ativo. Solicite outro link em Esqueci minha senha.", "error");
    return;
  }
  const permission = await supabase.rpc("liga_admin_session");
  if (permission.error || permission.data !== true) {
    notice(authNotice, "Não foi possível confirmar sua autorização. Tente de novo em instantes.", "error");
    return;
  }
  const { error } = await supabase.auth.updateUser({ password: data.get("password") });
  if (error) {
    notice(authNotice, "Não foi possível salvar a senha. Escolha uma senha nova com pelo menos 12 caracteres.", "error");
    return;
  }
  sessionStorage.removeItem(passwordModeKey);
  form.reset();
  if (await authorize(session)) notice(panelNotice, "Senha definida com sucesso.", "success");
});

async function endSession(messageTarget) {
  try {
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) {
      notice(messageTarget, "Não foi possível sair. Tente novamente.", "error");
      return;
    }
    sessionStorage.removeItem(passwordModeKey);
    emailField.textContent = "";
    notice(panelNotice);
    notice(authNotice);
    show("login");
  } catch {
    notice(messageTarget, "Não foi possível sair. Tente novamente.", "error");
  }
}

byId("sign-out").addEventListener("click", () => endSession(panelNotice));
byId("cancel-password").addEventListener("click", () => endSession(authNotice));
byId("open-recovery").addEventListener("click", () => {
  byId("recovery-form").elements.email.value = byId("login-form").elements.email.value;
  notice(authNotice);
  show("recovery");
});
byId("back-to-login").addEventListener("click", () => {
  notice(authNotice);
  show("login");
});

const panelSections = {
  overview: ["Visão geral", "Gerencie seu catálogo da LIGA Sports."],
  products: ["Produtos", "Gerencie os produtos do catálogo."],
  segments: ["Segmentos", "Gerencie as linhas do catálogo."],
  categories: ["Categorias", "Organize os tipos de produtos de cada segmento."],
  banners: ["Banners e capas", "Gerencie a capa principal e as imagens dos segmentos."],
  settings: ["Configurações", "Gerencie sua conta e as informações comerciais."]
};

byId("change-password").addEventListener("click", async event => {
  const button = event.currentTarget;
  if (button.disabled || !emailField.textContent) return;
  button.disabled = true;
  notice(panelNotice, "Solicitando o link de alteração de senha…");
  try {
    const { error } = await supabase.auth.resetPasswordForEmail(emailField.textContent, {
      redirectTo: new URL("index.html", location.href).href
    });
    if (error) throw error;
    notice(panelNotice, "Confira seu e-mail para alterar a senha com o link seguro.", "success");
  } catch {
    notice(panelNotice, "Não foi possível enviar o link. Tente novamente em alguns minutos.", "error");
  } finally {
    button.disabled = false;
  }
});

const menu = byId("menu-toggle");
function setMenu(open) {
  menu.setAttribute("aria-expanded", String(open));
  byId("panel").classList.toggle("menu-open", open);
}
menu.addEventListener("click", () => setMenu(menu.getAttribute("aria-expanded") === "false"));
for (const button of document.querySelectorAll("[data-section]")) {
  button.addEventListener("click", () => {
    const section = button.dataset.section;
    const [title, description] = panelSections[section];
    byId("panel-title").textContent = title;
    byId("panel-description").textContent = description;
    byId("account-card").hidden = section !== "settings";
    byId("change-password").hidden = section !== "settings";
    showProducts(section === "products");
    void showManagement(section === "products" ? null : section);

    byId("sidebar").querySelector("[aria-current]")?.removeAttribute("aria-current");
    button.setAttribute("aria-current", "page");
    setMenu(false);
    if (button.matches(":focus-visible")) byId("panel-title").focus();
  });
}

supabase.auth.onAuthStateChange(event => {
  if (event === "SIGNED_OUT" && !byId("panel").hidden) {
    sessionStorage.removeItem(passwordModeKey);
    emailField.textContent = "";
    show("login");
  }
});

async function start() {
  if (callback) {
    const session = callback.invalid ? null : await authenticatePasswordLink(supabase.auth, callback);
    if (!session) {
      show("login");
      notice(authNotice, "Este link é inválido ou expirou. Solicite um novo link para continuar.", "error");
      return;
    }
    rememberPasswordMode(session, callback.mode);
    await authorize(session);
    return;
  }
  const { data: { session }, error } = await supabase.auth.getSession();
  if (error || !session) show("login");
  else await authorize(session);
}

start().catch(() => {
  show("login");
  notice(authNotice, "Não foi possível carregar a sessão. Tente entrar novamente.", "error");
});
