
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// Dane projektu Supabase.
// Wklej tutaj swoje dotychczasowe dane.
// Nie używaj klucza service_role ani secret.
const SUPABASE_URL = "https://stthzulxvinhhogfgmwo.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_qhdCEaArdcaaPNyxM84F9g_WRBrnHtB";
const PUSH_PUBLIC_KEY = "BIWQxwm1HSaqCbweU_iKk94iQMLi3gvAo142MypqXz7LoyCzhfkxXkBZ5vMtfZQ3QccsNmnV-2khtiACStTt0i0";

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
let isRefreshing = false;

const savedName = () =>
  localStorage.getItem("family-shopping-name") || "";

const showToast = message => {
  toastEl.textContent = message;
  toastEl.classList.add("show");

  clearTimeout(toastTimer);

  toastTimer = setTimeout(
    () => toastEl.classList.remove("show"),
    2600
  );
};

const setConnection = (label, online = false) => {
  $("#connection").textContent = label;
  $("#connection").classList.toggle("online", online);
};

const escapeText = value =>
  String(value).replace(/[&<>"']/g, ch => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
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

  $("#listTitle").textContent =
    activeTab === "todo" ? "Do kupienia" : "Kupione";

  $("#listSubtitle").textContent =
    activeTab === "todo"
      ? "Produkty czekające na zakupy"
      : "Produkty już kupione";

  clearButton.textContent =
    activeTab === "todo" ? "Wyczyść listę" : "Wyczyść kupione";

  const visible = activeTab === "todo" ? todo : bought;

  productsEl.innerHTML = visible.map(row => `
    <li class="product" data-id="${escapeText(row.id)}">

      <button
        class="check-button ${row.purchased ? "checked" : ""}"
        data-action="toggle"
        aria-label="${row.purchased ? "Przywróć na listę" : "Oznacz jako kupione"}"
      >${row.purchased ? "✓" : ""}</button>

      <div class="product-main">
        <div class="product-name">${escapeText(row.name)}</div>
        <div class="product-author">
          Dodał(a): ${escapeText(row.author || "Nieznany")}
        </div>
      </div>

      <div class="product-actions">
        <button
          class="icon-button"
          data-action="edit"
          aria-label="Edytuj produkt"
          title="Edytuj"
        >✎</button>

        <button
          class="icon-button delete"
          data-action="delete"
          aria-label="Usuń produkt"
          title="Usuń"
        >×</button>
      </div>

    </li>
  `).join("");

  emptyEl.hidden = visible.length !== 0;
}

// Ręczne i automatyczne odświeżanie listy.
async function refreshRows(manual = false) {
  if (!db) return;

  if (isRefreshing) return;

  if (!navigator.onLine) {
    if (manual) showToast("Brak połączenia z internetem.");
    return;
  }

  isRefreshing = true;

  if (manual && refreshButton) {
    refreshButton.disabled = true;
    refreshButton.textContent = "⏳ Odświeżam...";
  }

  try {
    const { data, error } = await db
      .from("shopping_items")
      .select("id,name,author,purchased,created_at")
      .order("created_at", { ascending: true });

    if (error) throw error;

    rows = data || [];
    render();

    if (manual) {
      showToast("Lista została odświeżona!");
    }

  } catch (error) {
    console.error(error);

    if (manual) {
      showToast("Nie udało się odświeżyć listy.");
    }

  } finally {
    isRefreshing = false;

    if (manual && refreshButton) {
      refreshButton.disabled = false;
      refreshButton.textContent = "↻ Odśwież";
    }
  }
}

// Tworzenie przycisku odświeżania.
const refreshButton = document.createElement("button");

refreshButton.type = "button";
refreshButton.textContent = "↻ Odśwież";
refreshButton.setAttribute("aria-label", "Odśwież listę zakupów");

refreshButton.style.cssText = `
  display: block;
  margin-top: 12px;
  padding: 10px 16px;
  border: 1px solid #cccccc;
  border-radius: 12px;
  background: transparent;
  color: inherit;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
`;

refreshButton.addEventListener("click", () => refreshRows(true));
// Przycisk włączania powiadomień.
const pushButton = document.createElement("button");

pushButton.type = "button";
pushButton.textContent = "Włącz powiadomienia";
pushButton.style.cssText = refreshButton.style.cssText;
pushButton.style.marginTop = "8px";

if (refreshAnchor) {
  refreshAnchor.insertAdjacentElement("afterend", pushButton);
  pushButton.insertAdjacentElement("afterend", refreshButton);
}

function decodeVapidKey(value) {
  const padding = "=".repeat((4 - value.length % 4) % 4);
  const base64 = (value + padding)
    .replace(/-/g, "+")
    .replace(/_/g, "/");

  const raw = atob(base64);

  return Uint8Array.from(raw, char => char.charCodeAt(0));
}

pushButton.addEventListener("click", async () => {
  try {
    if (!("serviceWorker" in navigator) ||
        !("PushManager" in window)) {
      showToast("Ta przeglądarka nie obsługuje powiadomień.");
      return;
    }

    if (Notification.permission === "denied") {
      showToast("Powiadomienia są zablokowane w ustawieniach przeglądarki.");
      return;
    }

    if (!PUSH_PUBLIC_KEY ||
        PUSH_PUBLIC_KEY.includes("WKLEJ_TUTAJ")) {
      showToast("Brakuje publicznego klucza VAPID.");
      return;
    }

    pushButton.disabled = true;
    pushButton.textContent = "Włączanie...";

    const permission = await Notification.requestPermission();

    if (permission !== "granted") {
      showToast("Nie udzielono zgody na powiadomienia.");
      return;
    }

    const registration = await navigator.serviceWorker.ready;

    let subscription =
      await registration.pushManager.getSubscription();

    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: decodeVapidKey(PUSH_PUBLIC_KEY)
      });
    }

    const { error } = await db
      .from("push_subscriptions")
      .insert({
        endpoint: subscription.endpoint,
        subscription: subscription.toJSON()
      });

    if (error && error.code !== "23505") {
      throw error;
    }

    pushButton.textContent = "Powiadomienia włączone";
    showToast("Ten telefon jest zapisany do powiadomień!");

  } catch (error) {
    console.error("Push subscription error:", error);
    showToast("Nie udało się włączyć powiadomień.");
  } finally {
    pushButton.disabled = false;

    if (pushButton.textContent === "Włączanie...") {
      pushButton.textContent = "Włącz powiadomienia";
    }
  }
});

// Umieszczenie przycisku pod opisem listy.
const refreshAnchor = $("#listSubtitle");

if (refreshAnchor) {
  refreshAnchor.insertAdjacentElement("afterend", refreshButton);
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
  const { error } = await db
    .from("shopping_items")
    .update(values)
    .eq("id", id);

  if (error) {
    console.error(error);
    showToast("Nie udało się zapisać zmiany.");
  }
}

async function deleteProduct(id) {
  if (!confirm("Usunąć ten produkt ze wspólnej listy?")) return;

  const { error } = await db
    .from("shopping_items")
    .delete()
    .eq("id", id);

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

  const { error } = await db
    .from("shopping_items")
    .delete()
    .eq("purchased", isBought);

  if (error) {
    console.error(error);
    showToast("Nie udało się wyczyścić zakładki.");
  } else {
    showToast(
      isBought
        ? "Historia kupionych produktów wyczyszczona."
        : "Lista do kupienia wyczyszczona."
    );
  }
}

function subscribe() {
  if (channel) db.removeChannel(channel);

  channel = db
    .channel("shopping-items-live")
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "shopping_items"
      },
      () => refreshRows()
    )
    .subscribe(status => {
      setConnection(
        status === "SUBSCRIBED" ? "Połączono" : "Łączenie…",
        status === "SUBSCRIBED"
      );
    });
}

// Zapisywanie nazwy użytkownika.
nameForm.addEventListener("submit", event => {
  event.preventDefault();

  const value = nameInput.value.trim();

  if (!value) return;

  localStorage.setItem("family-shopping-name", value);
  showMainScreen();
});

// Zmiana nazwy użytkownika.
$("#changeName").addEventListener("click", () => {
  nameInput.value = savedName();
  mainPanel.hidden = true;
  namePanel.hidden = false;
  nameInput.focus();
});

// Dodawanie produktu.
addForm.addEventListener("submit", async event => {
  event.preventDefault();

  const value = productInput.value.trim();

  if (value) await addProduct(value);
});

// Przełączanie zakładek.
document.querySelectorAll(".tab").forEach(button => {
  button.addEventListener("click", () => {
    activeTab = button.dataset.tab;

    document.querySelectorAll(".tab").forEach(tab => {
      tab.classList.toggle("active", tab === button);
    });

    render();
  });
});

// Obsługa produktów.
productsEl.addEventListener("click", async event => {
  const button = event.target.closest("button[data-action]");

  if (!button) return;

  const li = button.closest("li[data-id]");
  const row = rows.find(item => item.id === li?.dataset.id);

  if (!row) return;

  const action = button.dataset.action;

  if (action === "toggle") {
    await updateProduct(row.id, {
      purchased: !row.purchased
    });
  }

  if (action === "delete") {
    await deleteProduct(row.id);
  }

  if (action === "edit") {
    const changed = prompt("Edytuj nazwę produktu:", row.name);

    if (changed === null) return;

    if (!changed.trim()) {
      return showToast("Nazwa produktu nie może być pusta.");
    }

    await updateProduct(row.id, {
      name: changed.trim()
    });
  }
});

// Czyszczenie aktualnej zakładki.
clearButton.addEventListener("click", clearCurrentTab);

// Uruchamianie aplikacji.
if (
  !SUPABASE_URL.startsWith("https://") ||
  SUPABASE_URL.includes("WKLEJ_TUTAJ") ||
  SUPABASE_ANON_KEY.includes("WKLEJ_TUTAJ")
) {
  setConnection("Konfiguracja");
  showNameScreen();

  showToast(
    "Uzupełnij dane Supabase w pliku app.js. Instrukcja jest w README."
  );

} else {
  db = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

  if (savedName()) {
    showMainScreen();
  } else {
    showNameScreen();
  }

  refreshRows().then(() => subscribe());

  window.addEventListener("online", () => {
    setConnection("Połączono", true);
    refreshRows();
  });

  window.addEventListener("offline", () => {
    setConnection("Offline");
  });
}

// Rejestracja aplikacji PWA.
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("./sw.js")
      .catch(console.warn);
  });
}
