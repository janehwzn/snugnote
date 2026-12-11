"use strict";
// Templates: ready-made pages (yearly planner, travel planner, meeting notes…) with a cover, an icon and laid-out
// content. A new, empty page offers them under its title; "Templates" on Home, in the sidebar and in ⌘K opens the
// gallery, where each one can be previewed before it's used.
//
// Pages are written in the same block format as every other page (see sw.js), so a page made from a template is
// just a normal page: everything in it can be edited, moved or deleted.
// Uses the app's own helpers from viewer/app.js (items, createPage, savePage, route, ...).
(() => {
  // ---- building blocks

  const uid = () => crypto.randomUUID();
  // Text with **bold** and _italic_.
  function rt(s) {
    const out = [];
    for (const part of String(s ?? "").split(/(\*\*[^*]+\*\*|_[^_]+_)/g)) {
      if (!part) continue;
      const bold = /^\*\*.+\*\*$/.test(part), italic = !bold && /^_.+_$/.test(part);
      const text = bold ? part.slice(2, -2) : italic ? part.slice(1, -1) : part;
      out.push({ type: "text", text: { content: text, link: null }, plain_text: text, href: null,
        annotations: { bold, italic, strikethrough: false, underline: false, code: false, color: "default" } });
    }
    return out;
  }
  const B = (type, data, kids) => ({ object: "block", id: uid(), type, [type]: data, has_children: !!kids?.length, ...(kids?.length ? { children: kids } : {}) });
  const head = (n) => (t, color = "default", kids) => B("heading_" + n, { rich_text: rt(t), color, is_toggleable: !!kids }, kids);
  const h1 = head(1), h2 = head(2), h3 = head(3);
  const p = (t = "", color = "default") => B("paragraph", { rich_text: rt(t), color });
  const todo = (t, checked = false) => B("to_do", { rich_text: rt(t), checked, color: "default" });
  const li = (t, kids) => B("bulleted_list_item", { rich_text: rt(t), color: "default" }, kids);
  const ol = (t, kids) => B("numbered_list_item", { rich_text: rt(t), color: "default" }, kids);
  const toggle = (t, kids = [p()]) => B("toggle", { rich_text: rt(t), color: "default" }, kids);
  const callout = (emoji, color, t) => B("callout", { rich_text: rt(t), icon: { type: "emoji", emoji }, color });
  const quote = (t) => B("quote", { rich_text: rt(t), color: "default" });
  const hr = () => B("divider", {});
  const table = (rows) => B("table", { table_width: rows[0].length, has_column_header: true, has_row_header: false },
    rows.map((r) => B("table_row", { cells: r.map((c) => rt(c)) })));

  // ---- dates the templates fill in

  function when() {
    const now = new Date();
    const fmt = (d, o) => d.toLocaleDateString(undefined, o);
    const monday = new Date(now);
    monday.setDate(now.getDate() - ((now.getDay() + 6) % 7));
    const week = Array.from({ length: 7 }, (_, i) => { const d = new Date(monday); d.setDate(monday.getDate() + i); return d; });
    return {
      // From November on, a yearly planner is usually for the year ahead.
      year: now.getMonth() >= 10 ? now.getFullYear() + 1 : now.getFullYear(),
      today: fmt(now, { month: "short", day: "numeric", year: "numeric" }),
      todayLong: fmt(now, { weekday: "long", month: "long", day: "numeric" }),
      month: fmt(now, { month: "long", year: "numeric" }),
      week: week.map((d) => [fmt(d, { weekday: "long" }), fmt(d, { month: "short", day: "numeric" })]),
      weekOf: fmt(monday, { month: "short", day: "numeric" }),
    };
  }
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

  // ---- the templates

  const T = [
    {
      key: "yearly", name: "Yearly planner", icon: "🗓️", group: "Planning",
      blurb: "Goals for every part of life, quarter and month plans, habits and a year-end review.",
      title: (w) => `${w.year} Yearly planner`,
      blocks: (w) => [
        callout("✨", "purple_background", `**My word for ${w.year}:** _one word for the year you want_`),
        h2("🎯 Goals by area", "purple"),
        table([["Area", "Goal", "Why it matters", "Status"],
          ["🏃 Health", "", "", "⚪ Not started"], ["💼 Career", "", "", "⚪ Not started"], ["💰 Money", "", "", "⚪ Not started"],
          ["💛 Relationships", "", "", "⚪ Not started"], ["🌱 Growth", "", "", "⚪ Not started"], ["🎈 Fun", "", "", "⚪ Not started"]]),
        h2("🌸 Quarter by quarter", "pink"),
        ...[["Q1", "Jan – Mar", "🌱"], ["Q2", "Apr – Jun", "☀️"], ["Q3", "Jul – Sep", "🌊"], ["Q4", "Oct – Dec", "🍂"]].map(([q, m, e]) =>
          h3(`${e} ${q} · ${m}`, "default", [todo("Big goal for this quarter"), todo("Second goal"), p("_How did it go?_", "gray")])),
        h2("📅 Month by month", "blue"),
        ...MONTHS.map((m) => h3(m, "default", [li("**Focus:** "), li("**Key dates:** "), li("**Wins:** ")])),
        h2("🔁 Habits to build", "green"),
        todo("Move every day"), todo("Read 20 pages"), todo("Screen-free evenings"),
        hr(),
        quote("Small steps every day add up to a year you're proud of."),
        h2("📝 Year-end review", "orange"),
        toggle("What am I most proud of?"), toggle("What did I learn?"), toggle(`What will I carry into ${w.year + 1}?`),
      ],
    },
    {
      key: "weekly", name: "Weekly planner", icon: "📅", group: "Planning",
      blurb: "Top three priorities, a plan for each day, a habit check and a short reflection.",
      title: (w) => `Week of ${w.weekOf}`,
      blocks: (w) => [
        callout("🌟", "yellow_background", "**Top 3 this week.** What would make this week a win?"),
        todo("First priority"), todo("Second priority"), todo("Third priority"),
        h2("🗓️ The week", "blue"),
        ...w.week.flatMap(([day, date], i) => [h3(`${day} · ${date}`, i >= 5 ? "pink" : "default"), todo(i >= 5 ? "Something restful" : "Something to do"), todo("")]),
        h2("✅ Habits", "green"),
        table([["Habit", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"], ...["💧 Water", "🏃 Move", "📖 Read"].map((h) => [h, "⬜", "⬜", "⬜", "⬜", "⬜", "⬜", "⬜"])]),
        p("_Swap ⬜ for ✅ on the days you do it._", "gray"),
        h2("💭 Reflection", "purple"),
        toggle("What went well?"), toggle("What could be better?"), toggle("Next week I want to…"),
      ],
    },
    {
      key: "travel", name: "Travel planner", icon: "✈️", group: "Personal",
      blurb: "Bookings, a day-by-day itinerary, packing list, places to eat and a budget.",
      title: () => "Travel planner",
      blocks: () => [
        callout("🧭", "blue_background", "**Destination:** … · **Dates:** … · **Travelling with:** …"),
        h2("✈️ Bookings", "blue"),
        table([["Type", "Details", "Confirmation", "Cost"], ["✈️ Flight", "", "", ""], ["🏨 Stay", "", "", ""], ["🚆 Getting around", "", "", ""], ["🛡️ Insurance", "", "", ""]]),
        h2("🗺️ Itinerary", "green"),
        ...["Day 1 · Arrive", "Day 2 · Explore", "Day 3 · Head home"].map((d) => h3(d, "default", [li("**Morning:** "), li("**Afternoon:** "), li("**Evening:** ")])),
        h2("🎒 Packing list", "orange"),
        h3("Essentials"), todo("Passport or ID"), todo("Phone and charger"), todo("Travel adapter"), todo("Wallet and cards"), todo("Medication"),
        h3("Clothes"), todo("Comfortable shoes"), todo("A warm layer"), todo("Sleepwear"),
        h3("Toiletries"), todo("Toothbrush and toothpaste"), todo("Sunscreen"),
        h2("🍜 Places to eat", "red"), li(""),
        h2("📸 Must-see", "purple"), li(""),
        h2("💰 Budget", "yellow"),
        table([["Category", "Planned", "Spent"], ["Flights", "", ""], ["Stay", "", ""], ["Food", "", ""], ["Activities", "", ""], ["Transport", "", ""], ["**Total**", "", ""]]),
        callout("💡", "gray_background", "Tip: drop booking confirmations (PDFs or screenshots) right onto this page."),
      ],
    },
    {
      key: "meeting", name: "Meeting notes", icon: "🤝", group: "Work",
      blurb: "Agenda, notes, decisions and action items with owners, all in one place.",
      title: (w) => `Meeting notes · ${w.today}`,
      blocks: (w) => [
        callout("📌", "purple_background", `**Date:** ${w.today} · **Attendees:** … · **Goal:** …`),
        h2("📋 Agenda", "purple"), ol("First topic"), ol("Second topic"), ol("Questions"),
        h2("📝 Notes", "blue"), p(""),
        h2("✅ Decisions", "green"), li(""),
        h2("🚀 Action items", "orange"), todo("Task · **owner** · due date"), todo("Task · **owner** · due date"),
        toggle("🔗 Links and files"),
      ],
    },
    {
      key: "journal", name: "Daily journal", icon: "📓", group: "Personal",
      blurb: "Gratitude, an intention for the day, your mood, and an evening look back.",
      title: (w) => w.todayLong,
      blocks: () => [
        quote("Today is a good day to have a good day."),
        h2("☀️ Morning", "orange"),
        h3("I'm grateful for…"), ol(""), ol(""), ol(""),
        h3("Today's intention"), p("_One thing that would make today feel good._", "gray"),
        callout("🌈", "yellow_background", "**Mood:** 😄 😊 😐 😔 😣 _(keep the one that fits)_"),
        h2("🌙 Evening", "blue"),
        h3("Highlights"), li(""),
        h3("What I learned"), p(""),
        h3("Tomorrow I'll…"), todo(""),
      ],
    },
    {
      key: "project", name: "Project plan", icon: "🚀", group: "Work",
      blurb: "The goal, milestones with dates, tasks by stage, risks and resources.",
      title: () => "Project plan",
      blocks: () => [
        callout("🎯", "blue_background", "**Goal:** … · **Deadline:** … · **Owner:** …"),
        h2("🌟 Why this matters", "purple"), p("_What changes when this is done?_", "gray"),
        h2("🏁 Milestones", "blue"),
        table([["Milestone", "Date", "Status"], ["Kick-off", "", "🟢 Done"], ["First draft", "", "🟡 In progress"], ["Feedback round", "", "⚪ Not started"], ["Launch 🎉", "", "⚪ Not started"]]),
        h2("🧩 Tasks", "green"),
        h3("To do"), todo("Next task"), todo(""),
        h3("Doing"), todo("Task in progress"),
        h3("Done"), todo("Write the plan", true),
        h2("⚠️ Risks and open questions", "orange"), li(""),
        h2("📚 Resources", "gray"), li(""),
      ],
    },
    {
      key: "recipe", name: "Recipe", icon: "🍲", group: "Personal",
      blurb: "Servings and timings, a tick-off ingredient list, steps and your own tweaks.",
      title: () => "New recipe",
      blocks: () => [
        callout("⏱️", "orange_background", "**Serves:** 4 · **Prep:** 15 min · **Cook:** 30 min"),
        h2("🧺 Ingredients", "orange"), todo("Ingredient"), todo("Ingredient"), todo("Ingredient"),
        h2("👩‍🍳 Steps", "red"), ol("First step"), ol("Next step"), ol("Serve and enjoy"),
        h2("💡 Notes and tweaks", "yellow"), li(""),
        callout("⭐", "yellow_background", "**Rating:** ⭐⭐⭐⭐⭐ · **Would make again:** yes"),
      ],
    },
    {
      key: "reading", name: "Reading list", icon: "📚", group: "Personal",
      blurb: "Books with status and ratings, favourite quotes, notes and a reading goal.",
      title: () => "Reading list",
      blocks: (w) => [
        callout("📖", "green_background", "**Currently reading:** … · page … of …"),
        h2("📚 My books", "green"),
        table([["Title", "Author", "Status", "Rating"], ["", "", "📖 Reading", ""], ["", "", "🔖 Up next", ""], ["", "", "✅ Finished", "⭐⭐⭐⭐⭐"]]),
        h2("✨ Favourite quotes", "purple"), quote("A quote that stayed with you."),
        h2("📝 Book notes", "blue"), toggle("Book title · key ideas"),
        h2("🎯 Reading goal", "orange"), callout("🏆", "yellow_background", `**Goal:** 12 books in ${w.year}`),
      ],
    },
    {
      key: "habits", name: "Habit tracker", icon: "✅", group: "Planning",
      blurb: "A week-by-week grid, streaks to beat and a reminder of why each habit matters.",
      title: () => "Habit tracker",
      blocks: () => [
        callout("🌱", "green_background", "Small habits, big changes. Swap ⬜ for ✅ each day you show up."),
        h2("📆 This week", "green"),
        table([["Habit", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
          ...["💧 Drink water", "🏃 Exercise", "📖 Read", "🧘 Meditate", "😴 In bed by 11"].map((h) => [h, "⬜", "⬜", "⬜", "⬜", "⬜", "⬜", "⬜"])]),
        h2("📈 Streaks", "blue"),
        table([["Habit", "Goal", "Current streak", "Best streak"], ["💧 Drink water", "Every day", "0", "0"], ["🏃 Exercise", "4× a week", "0", "0"]]),
        h2("🧠 Why these habits?", "purple"), toggle("💧 Drink water"), toggle("🏃 Exercise"),
      ],
    },
    {
      key: "budget", name: "Monthly budget", icon: "💰", group: "Planning",
      blurb: "Income and a savings goal, fixed costs, everyday spending and a month-end check-in.",
      title: (w) => `${w.month} budget`,
      blocks: () => [
        callout("💵", "yellow_background", "**Income this month:** … · **Savings goal:** …"),
        h2("🏠 Fixed costs", "orange"),
        table([["Item", "Budget", "Actual"], ["Rent or mortgage", "", ""], ["Utilities", "", ""], ["Phone and internet", "", ""], ["Insurance", "", ""], ["Subscriptions", "", ""]]),
        h2("🛒 Everyday spending", "blue"),
        table([["Category", "Budget", "Actual"], ["Groceries", "", ""], ["Eating out", "", ""], ["Transport", "", ""], ["Shopping", "", ""], ["Fun", "", ""]]),
        h2("🐷 Savings and goals", "green"), todo("Move savings on payday"), todo("Check subscriptions"),
        h2("📝 Month-end check-in", "purple"), toggle("Where did the money go?"), toggle("What will I change next month?"),
      ],
    },
  ];
  // Journal Studio: the first collection is deliberately free and fully editable.
  // Paid collections should use server-verified entitlements before being sold.
  const JOURNAL_STUDIO = [
    {
      key: "little-moments", name: "Little moments", icon: "📸", group: "Journaling",
      blurb: "A gentle scrapbook for photos, tickets, keepsakes and the stories behind them.",
      title: (w) => `Little moments · ${w.month}`,
      blocks: () => [
        callout("🌼", "yellow_background", "A small collection of moments worth keeping. Add your own photos, ticket stubs, and memories anywhere on this page."),
        h2("📷 A moment I want to remember", "pink"),
        p("_Drop a photo here. What was happening just outside the frame?_", "gray"),
        h2("🎟️ Little keepsakes", "orange"),
        p("_A ticket, a café receipt, a postcard, a pressed flower…_", "gray"),
        h2("💌 The story behind it", "purple"),
        p("_Where was I? Who was there? How did it feel?_", "gray"),
        hr(),
        quote("The ordinary days are the ones that make a life."),
      ],
    },
    {
      key: "gratitude-garden", name: "Gratitude garden", icon: "🌷", group: "Journaling",
      blurb: "Three little joys, a mood check-in, and a softer ending to the day.",
      title: (w) => `Gratitude garden · ${w.today}`,
      blocks: () => [
        callout("🌱", "green_background", "You don't have to feel happy all the time. Every feeling belongs here."),
        h2("🌤️ How does today feel?", "green"),
        p("☀️ Joyful  ·  🌿 Peaceful  ·  ☁️ Thoughtful  ·  🌧️ Heavy  ·  🌙 Tired"),
        p("_Choose a word of your own if none of these fit._", "gray"),
        h2("💛 Three little things", "orange"),
        ol("_A person, a place, or a moment…_"),
        ol("_Something I noticed…_"),
        ol("_A kindness I received or offered…_"),
        h2("🫖 What do I need?", "purple"),
        p("_Rest? Company? Quiet? Permission to begin again?_", "gray"),
        h2("🌷 A note to myself", "pink"), p(""),
        quote("Every feeling deserves a place to grow."),
      ],
    },
    {
      key: "sunday-reset", name: "Soft Sunday reset", icon: "☕", group: "Journaling",
      blurb: "Plan gently: what matters, what can wait, and what will make this week yours.",
      title: (w) => `A softer week · ${w.weekOf}`,
      blocks: () => [
        callout("☕", "yellow_background", "This week is not a race. Make space for what matters."),
        h2("🌸 Things I'm looking forward to", "pink"), li(""),
        h2("🍯 The three things that matter", "orange"),
        todo(""), todo(""), todo(""),
        h2("🌿 A little care for myself", "green"),
        todo("A moment outside"), todo("Something creative"), todo("Time to rest"),
        h2("🧺 Things I can let go", "purple"), p(""),
        h2("💌 A note for next Sunday", "blue"), p(""),
        quote("Gentle progress is still progress."),
      ],
    },
  ];
  T.push(...JOURNAL_STUDIO);

  const cover = (t) => `/viewer/templates/covers/${t.key}.svg`;
  const build = (t) => { const w = when(); return { title: t.title(w), icon: t.icon, cover: cover(t), blocks: t.blocks(w) }; };

  const groups = ["All", "Journaling", "Planning", "Personal", "Work"];

  function open() {
    const opener = document.activeElement;
    const dialog = document.createElement("dialog");
    dialog.className = "modal local-templates";
    dialog.innerHTML = '<button class="ghost modal-x" aria-label="Close">×</button><div class="template-body"></div>';
    dialog.setAttribute("aria-labelledby", "template-title");
    document.body.appendChild(dialog);
    dialog.querySelector(".modal-x").onclick = () => dialog.close();
    dialog.addEventListener("close", () => { dialog.remove(); opener?.focus(); });
    const body = dialog.querySelector(".template-body");
    let group = "All";

    function list() {
      const visible = T.filter((entry) => group === "All" || entry.group === group);
      body.innerHTML = `<h2 id="template-title">Templates</h2>
        <div class="template-groups" aria-label="Filter templates">${groups.map((name) => `<button type="button" class="btn" aria-pressed="${name === group}" data-group="${name}">${name}</button>`).join("")}</div>
        <div class="template-grid">${visible.map((entry) => `<button type="button" class="template-card" data-key="${entry.key}"><img src="${cover(entry)}" alt=""><span><strong>${entry.icon} ${esc(entry.name)}</strong><small>${esc(entry.blurb)}</small></span></button>`).join("")}</div>`;
      body.querySelectorAll("[data-group]").forEach((button) => {
        button.onclick = () => { group = button.dataset.group; list(); body.querySelector('[aria-pressed="true"]').focus(); };
      });
      body.querySelectorAll("[data-key]").forEach((button) => {
        button.onclick = () => preview(visible.find((entry) => entry.key === button.dataset.key));
      });
    }

    function preview(entry) {
      const page = build(entry);
      body.innerHTML = `<button type="button" class="btn template-back">← All templates</button>
        <h2 id="template-title">${entry.icon} ${esc(page.title)}</h2>
        <div class="template-preview"><img src="${page.cover}" alt="">${window.NL.renderBlocks(page.blocks)}</div>
        <p class="err" role="alert"></p><button type="button" class="btn primary template-use">Use this template</button>`;
      body.querySelector(".template-back").onclick = () => { list(); body.querySelector('[aria-pressed="true"]').focus(); };
      const use = body.querySelector(".template-use");
      use.onclick = async () => {
        use.disabled = true;
        try {
          await current?.editor?.flush();
          const created = await createPage(null, false, page);
          dialog.close();
          location.hash = "#/" + created.id;
        } catch (error) {
          body.querySelector(".err").textContent = error.message;
          use.disabled = false;
        }
      };
      use.focus();
    }

    list();
    dialog.showModal();
  }

  document.getElementById("templates-btn").onclick = open;
  window.SnugTemplates = { open };
})();
