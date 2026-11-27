import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// Wklej dane projektu Supabase. Nie używaj klucza service_role/secret.
const SUPABASE_URL = "https://stthzulxvinhhogfgmwo.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_qhdCEaArdcaaPNyxM84F9g_WRBrnHtB";

const $ = selector => document.querySelector(selector);
const namePanel = $("#namePanel");
const mainPanel = $("#mainPanel");
const nameForm = $("#nameForm");
const nameInput = $("#nameInput");
const currentName = $("#currentName");
const addForm = $("#addForm");
const productInput = $("#productInput");
const productsEl = $("#products");
const emptyEl = $("#empty");
const clearButton = $("#clearButton");
const toastEl = $("#toast");

let db = null;
let rows = [];
let activeTab = "todo";
let channel = null;
let toastTimer = null;

const savedName = () => localStorage.getItem("family-shopping-name") || "";
const showToast = message => {
  toastEl.textContent = message;
  toastEl.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove("show"), 2600);
};
const setConnection = (label, online = false) => {
  $("#connection").textContent = label;
  $("#connection").classList.toggle("online", online);
};
const escapeText = value => String(value).replace(/[&<>"']/g, ch => ({
  "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
}[ch]));

function showNameScreen() {
  namePanel.hidden = false;
  mainPanel.hidden = true;
  nameInput.value = savedName();
}
function showMainScreen() {
  namePanel.hidden = true;
  mainPanel.hidden = false;
  currentName.textContent = savedName();
  render();
}

function render() {
  const todo = rows.filter(row => !row.purchased);
  const bought = rows.filter(row => row.purchased);
  $("#todoCount").textContent = todo.length;
  $("#boughtCount").textContent = bought.length;
  $("#listTitle").textContent = activeTab === "todo" ? "Do kupienia" : "Kupione";
  $("#listSubtitle").textContent = activeTab === "todo"
    ? "Produkty czekające na zakupy"
    : "Produkty już kupione";
  clearButton.textContent = activeTab === "todo" ? "Wyczyść listę" : "Wyczyść kupione";

  const visible = activeTab === "todo" ? todo : bought;
  productsEl.innerHTML = visible.map(row => `
    <li class="product" data-id="${escapeText(row.id)}">
      <button class="check-button ${row.purchased ? "checked" : ""}" data-action="toggle"
        aria-label="${row.purchased ? "Przywróć na listę" : "Oznacz jako kupione"}">${row.purchased ? "✓" : ""}</button>
      <div class="product-main">
        <div class="product-name">${escapeText(row.name)}</div>
        <div class="product-author">Dodał(a): ${escapeText(row.author || "Nieznany")}</div>
      </div>
      <div class="product-actions">
        <button class="icon-button" data-action="edit" aria-label="Edytuj produkt" title="Edytuj">✎</button>
        <button class="icon-button delete" data-action="delete" aria-label="Usuń produkt" title="Usuń">×</button>
      </div>
    </li>`).join("");
  emptyEl.hidden = visible.length !== 0;
}

async function refreshRows() {
  const { data, error } = await db.from("shopping_items")
    .select("id,name,author,purchased,created_at")
    .order("created_at", { ascending: true });
  if (error) {
    console.error(error);
    showToast("Nie udało się pobrać listy. Sprawdź połączenie.");
    return;
  }
  rows = data || [];
  render();
}

async function addProduct(name) {
  const { error } = await db.from("shopping_items").insert({
    name,
    author: savedName(),
    purchased: false
  });
  if (error) {
    console.error(error);
    showToast("Nie udało się dodać produktu.");
  } else {
    productInput.value = "";
    productInput.focus();
  }
}

async function updateProduct(id, values) {
  const { error } = await db.from("shopping_items").update(values).eq("id", id);
  if (error) {
    console.error(error);
    showToast("Nie udało się zapisać zmiany.");
  }
}

async function deleteProduct(id) {
  if (!confirm("Usunąć ten produkt ze wspólnej listy?")) return;
  const { error } = await db.from("shopping_items").delete().eq("id", id);
  if (error) {
    console.error(error);
    showToast("Nie udało się usunąć produktu.");
  }
}

async function clearCurrentTab() {
  const isBought = activeTab === "bought";
  const message = isBought
    ? "Usunąć wszystkie produkty z zakładki „Kupione”? Tej operacji nie można cofnąć."
    : "Usunąć wszystkie produkty z zakładki „Do kupienia”? Tej operacji nie można cofnąć.";
  if (!confirm(message)) return;
  const { error } = await db.from("shopping_items").delete().eq("purchased", isBought);
  if (error) {
    console.error(error);
    showToast("Nie udało się wyczyścić zakładki.");
  } else {
    showToast(isBought ? "Historia kupionych produktów wyczyszczona." : "Lista do kupienia wyczyszczona.");
  }
}

function subscribe() {
  if (channel) db.removeChannel(channel);
  channel = db.channel("shopping-items-live")
    .on("postgres_changes", { event: "*", schema: "public", table: "shopping_items" }, () => refreshRows())
    .subscribe(status => {
      setConnection(status === "SUBSCRIBED" ? "Połączono" : "Łączenie…", status === "SUBSCRIBED");
    });
}

nameForm.addEventListener("submit", event => {
  event.preventDefault();
  const value = nameInput.value.trim();
  if (!value) return;
  localStorage.setItem("family-shopping-name", value);
  showMainScreen();
});
$("#changeName").addEventListener("click", () => {
  nameInput.value = savedName();
  mainPanel.hidden = true;
  namePanel.hidden = false;
  nameInput.focus();
});
addForm.addEventListener("submit", async event => {
  event.preventDefault();
  const value = productInput.value.trim();
  if (value) await addProduct(value);
});
document.querySelectorAll(".tab").forEach(button => button.addEventListener("click", () => {
  activeTab = button.dataset.tab;
  document.querySelectorAll(".tab").forEach(tab => tab.classList.toggle("active", tab === button));
  render();
}));
productsEl.addEventListener("click", async event => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  const li = button.closest("li[data-id]");
  const row = rows.find(item => item.id === li?.dataset.id);
  if (!row) return;
  const action = button.dataset.action;
  if (action === "toggle") await updateProduct(row.id, { purchased: !row.purchased });
  if (action === "delete") await deleteProduct(row.id);
  if (action === "edit") {
    const changed = prompt("Edytuj nazwę produktu:", row.name);
    if (changed === null) return;
    if (!changed.trim()) return showToast("Nazwa produktu nie może być pusta.");
    await updateProduct(row.id, { name: changed.trim() });
  }
});
clearButton.addEventListener("click", clearCurrentTab);

if (!SUPABASE_URL.startsWith("https://") || SUPABASE_URL.includes("WKLEJ_TUTAJ") || SUPABASE_ANON_KEY.includes("WKLEJ_TUTAJ")) {
  setConnection("Konfiguracja");
  showNameScreen();
  showToast("Uzupełnij dane Supabase w pliku app.js. Instrukcja jest w README.");
} else {
  db = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  if (savedName()) showMainScreen(); else showNameScreen();
  refreshRows().then(subscribe);
  window.addEventListener("online", () => { setConnection("Połączono", true); refreshRows(); });
  window.addEventListener("offline", () => setConnection("Offline"));
}
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(console.warn));
}
