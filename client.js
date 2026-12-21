window.__ModuleLoader__.load({
  id: "dsh-daily-briefing",
  factory: (require) => {
    const module = { exports: {} };
    const exports = module.exports;
    const React = require("react");
    const h = React.createElement;
    const { useCallback, useEffect, useState } = React;

    const API = "/dsh-daily-briefing/api";
    const CSS = [
      ".dll{display:flex;flex-direction:column;gap:14px;color:var(--dsw-alias-label-primary);height:100%;max-height:min(100%, calc(100vh - 88px));min-height:0;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;scrollbar-gutter:stable;scrollbar-width:thin;padding-right:8px;box-sizing:border-box}",
      ".dll::-webkit-scrollbar{width:10px}",
      ".dll::-webkit-scrollbar-thumb{background:rgba(127,127,127,.35);border-radius:999px;border:3px solid transparent;background-clip:content-box}",
      ".dll h2{margin:0;font-size:16px;font-weight:500;line-height:24px}",
      ".dll .sub{color:var(--dsw-alias-label-tertiary);font-size:12.5px;line-height:19px;margin:0}",
      ".dll .card{border:.5px solid var(--dsw-alias-border-l2);border-radius:10px;padding:14px 16px;display:flex;flex-direction:column;gap:10px}",
      ".dll .cardT{font-size:13px;font-weight:600;line-height:20px;display:flex;align-items:center;gap:8px}",
      ".dll .row{display:flex;justify-content:space-between;align-items:center;gap:10px 16px;flex-wrap:wrap}",
      ".dll .row>div:first-child{flex:1;min-width:180px}",
      ".dll .lbl{font-size:13px;line-height:19px}",
      ".dll .hint{color:var(--dsw-alias-label-tertiary);font-size:11.5px;line-height:17px;margin-top:3px}",
      ".dll input[type=text],.dll input[type=number],.dll input[type=time],.dll select,.dll textarea{background:transparent;border:1px solid var(--dsw-alias-border-l2);border-radius:6px;color:var(--dsw-alias-label-primary);font-size:12.5px;padding:5px 8px;outline:none;font-family:inherit}",
      ".dll input[type=text],.dll input[type=number],.dll input[type=time],.dll select{height:28px;min-width:150px}",
      ".dll textarea{width:100%;min-height:86px;line-height:18px;resize:vertical;box-sizing:border-box}",
      ".dll button{background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground,#fff);border:none;border-radius:6px;font-size:12.5px;height:30px;padding:0 12px;cursor:pointer}",
      ".dll button.ghost{background:transparent;border:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary)}",
      ".dll button:disabled{opacity:.5;cursor:default}",
      ".dll .days{display:flex;gap:6px;flex-wrap:wrap}",
      ".dll .day{background:transparent;border:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary);width:auto;padding:0 10px;height:28px}",
      ".dll .day.on{background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground,#fff);border-color:transparent}",
      ".dll .ok{color:var(--dsw-alias-success,#16a34a);font-size:12px;line-height:18px}",
      ".dll .err{color:var(--dsw-alias-danger,#dc2626);font-size:12px;line-height:18px;white-space:pre-wrap}",
      ".dll .savebar{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding-top:4px}",
      ".dll .grow{flex:1;min-width:160px}",
    ].join("");

    function shell(...children) {
      // Render the style element inside the component instead of touching
      // document.head, so unmounting this plugin removes all of its DOM.
      return h("div", { className: "dll" }, h("style", null, CSS), ...children);
    }

    function row(label, hint, control) {
      return h("div", { className: "row" },
        h("div", null,
          h("div", { className: "lbl" }, label),
          hint ? h("div", { className: "hint" }, hint) : null),
        control);
    }

    function DailyLifePanel() {
      const [data, setData] = useState(null);
      const [form, setForm] = useState(null);
      const [busy, setBusy] = useState(false);
      const [dirty, setDirty] = useState(false);
      const [msg, setMsg] = useState("");
      const [err, setErr] = useState("");

      const applyData = useCallback((next) => {
        setData(next);
        const c = next.config || {};
        setForm({
          city: c.city || "上海",
          time: c.time || "07:30",
          timezone: c.timezone || "",
          scheduleDays: Array.isArray(c.scheduleDays) ? c.scheduleDays.slice() : [1, 2, 3, 4, 5, 6, 7],
          weatherEnabled: c.weatherEnabled !== false,
          weatherDays: c.weatherDays ?? 3,
          newsEnabled: c.newsEnabled !== false,
          newsCount: c.newsCount ?? 5,
          newsTopic: c.newsTopic || "",
          feedsText: Array.isArray(c.feeds) ? c.feeds.join("\n") : "",
          writeDiary: c.writeDiary !== false,
          diaryLength: c.diaryLength || "medium",
          diaryStyle: c.diaryStyle || "gentle",
          diaryDir: c.diaryDir || "",
          workspaceDir: c.workspaceDir || "",
          autoSchedule: c.autoSchedule !== false,
        });
        setDirty(false);
      }, []);

      const load = useCallback(async (attempts = 1) => {
        setErr("");
        let lastError = null;
        for (let attempt = 0; attempt < attempts; attempt += 1) {
          if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 450));
          try {
            const res = await fetch(API + "/state", { credentials: "same-origin" });
            const json = await res.json();
            if (!json.ok) throw new Error(json.error || "加载失败");
            applyData(json);
            return true;
          } catch (error) {
            lastError = error;
          }
        }
        setErr(String(lastError && lastError.message ? lastError.message : lastError));
        return false;
      }, [applyData]);

      useEffect(() => {
        load();
      }, [load]);

      const set = (key, value) => {
        setForm((prev) => ({ ...prev, [key]: value }));
        setDirty(true);
        setMsg("");
      };

      const toggleDay = (day) => {
        setForm((prev) => {
          const current = prev.scheduleDays || [];
          const next = current.includes(day)
            ? current.filter((item) => item !== day)
            : current.concat(day).sort((a, b) => a - b);
          return { ...prev, scheduleDays: next.length ? next : [day] };
        });
        setDirty(true);
        setMsg("");
      };

      const save = async () => {
        if (!form) return;
        setBusy(true);
        setErr("");
        setMsg("");
        try {
          const feeds = String(form.feedsText || "")
            .split(/\r?\n/)
            .map((line) => line.trim())
            .filter(Boolean);
          const payload = {
            city: String(form.city || "").trim(),
            time: String(form.time || "").trim(),
            timezone: String(form.timezone || "").trim(),
            scheduleDays: form.scheduleDays,
            weatherEnabled: !!form.weatherEnabled,
            weatherDays: Number(form.weatherDays),
            newsEnabled: !!form.newsEnabled,
            newsCount: Number(form.newsCount),
            newsTopic: String(form.newsTopic || "").trim(),
            feeds,
            writeDiary: !!form.writeDiary,
            diaryLength: form.diaryLength,
            diaryStyle: form.diaryStyle,
            diaryDir: String(form.diaryDir || "").trim(),
            workspaceDir: String(form.workspaceDir || "").trim(),
            autoSchedule: !!form.autoSchedule,
          };
          const res = await fetch(API + "/config", {
            method: "POST",
            credentials: "same-origin",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(payload),
          });
          const json = await res.json();
          if (!json.ok) throw new Error(json.error || "保存失败");
          setDirty(false);
          // Config edits restart the plugin; retry briefly until the new
          // instance's settings route and schedule status are back.
          await new Promise((resolve) => setTimeout(resolve, 600));
          await load(12);
          setMsg(json.message || "已保存，设置会立即生效。");
        } catch (error) {
          setErr(String(error && error.message ? error.message : error));
        } finally {
          setBusy(false);
        }
      };

      if (err && !form) {
        return shell(
          h("h2", null, "每日简报"),
          h("div", { className: "err" }, err),
          h("div", null, h("button", { onClick: () => load() }, "重试")));
      }
      if (!form) return shell(h("h2", null, "每日简报"), h("p", { className: "sub" }, "加载中…"));

      const weekdays = (data && data.options && data.options.weekdays) || [
        { value: 1, label: "周一" }, { value: 2, label: "周二" }, { value: 3, label: "周三" },
        { value: 4, label: "周四" }, { value: 5, label: "周五" }, { value: 6, label: "周六" },
        { value: 7, label: "周日" },
      ];
      const diaryLengths = (data && data.options && data.options.diaryLengths) || [
        { value: "short", label: "短（50–100 字）" },
        { value: "medium", label: "中（100–200 字）" },
        { value: "long", label: "长（200–400 字）" },
      ];
      const diaryStyles = (data && data.options && data.options.diaryStyles) || [
        { value: "gentle", label: "温柔日常" },
        { value: "literary", label: "文艺细腻" },
        { value: "plain", label: "朴素直白" },
        { value: "humorous", label: "轻松幽默" },
      ];
      const schedule = (data && data.schedule) || { status: "正在检查定时任务…", error: "" };

      return shell(
        h("div", null,
          h("h2", null, "每日简报"),
          h("p", { className: "sub" }, "决定它什么时候做、做什么、做多少。保存后会自动更新定时任务，也会让下面的工具立刻按新设置工作。")),

        h("div", { className: "card" },
          h("div", { className: "cardT" }, "当前状态"),
          h("div", { className: "hint" },
            `默认执行：${(data && data.timingLabel) || "—"} · 今天：${(data && data.today) || "—"}`),
          h("div", { className: "hint" }, `定时任务：${schedule.status || "—"}`),
          schedule.error ? h("div", { className: "err" }, schedule.error) : null),

        h("div", { className: "card" },
          h("div", { className: "cardT" }, "什么时候做"),
          row("执行时间", "24 小时制，例如 07:30", h("input", {
            type: "time", value: form.time, onChange: (e) => set("time", e.target.value),
          })),
          row("时区", "IANA 时区，如 Asia/Shanghai；留空跟随系统", h("input", {
            type: "text", value: form.timezone, placeholder: "Asia/Shanghai", onChange: (e) => set("timezone", e.target.value),
          })),
          row("执行日", "选满七天就是每天；只选工作日或某几天都可以",
            h("div", { className: "days" }, weekdays.map((day) => h("button", {
              key: day.value,
              type: "button",
              className: "day" + (form.scheduleDays.includes(day.value) ? " on" : ""),
              onClick: () => toggleDay(day.value),
            }, day.label)))),
          row("自动维护定时任务", "开启后会自动创建/更新标题为「每日天气新闻日记」的任务；关闭会删除插件创建的任务",
            h("input", {
              type: "checkbox", checked: !!form.autoSchedule,
              onChange: (e) => set("autoSchedule", e.target.checked),
            }))),

        h("div", { className: "card" },
          h("div", { className: "cardT" }, "天气"),
          row("包含天气", "关掉后每日简报不再查询天气；daily_life_weather 工具仍可手动调用",
            h("input", {
              type: "checkbox", checked: !!form.weatherEnabled,
              onChange: (e) => set("weatherEnabled", e.target.checked),
            })),
          row("城市", "中英文都可以，例如 上海、北京、Tokyo", h("input", {
            type: "text", value: form.city, disabled: !form.weatherEnabled,
            onChange: (e) => set("city", e.target.value),
          })),
          row("预报天数", "1–7 天（含今天）", h("input", {
            type: "number", min: 1, max: 7, value: form.weatherDays, disabled: !form.weatherEnabled,
            onChange: (e) => set("weatherDays", e.target.value),
          }))),

        h("div", { className: "card" },
          h("div", { className: "cardT" }, "新闻"),
          row("包含新闻", "关掉后每日简报不再抓取新闻；daily_life_news 工具仍可手动调用",
            h("input", {
              type: "checkbox", checked: !!form.newsEnabled,
              onChange: (e) => set("newsEnabled", e.target.checked),
            })),
          row("新闻条数", "1–12 条", h("input", {
            type: "number", min: 1, max: 12, value: form.newsCount, disabled: !form.newsEnabled,
            onChange: (e) => set("newsCount", e.target.value),
          })),
          row("默认话题", "可选关键词；留空表示不限话题", h("input", {
            type: "text", value: form.newsTopic, placeholder: "例如 AI、科技、国际", maxLength: 60, disabled: !form.newsEnabled,
            onChange: (e) => set("newsTopic", e.target.value),
          })),
          row("新闻源", "每行一个 RSS/Atom 地址；失败的源会自动跳过；留空则使用默认的四个源",
            h("textarea", {
              value: form.feedsText, rows: 4,
              onChange: (e) => set("feedsText", e.target.value),
            }))),

        h("div", { className: "card" },
          h("div", { className: "cardT" }, "日记"),
          row("写当天日记", "关掉后每日简报不写日记；daily_life_write_diary 工具会拒绝写入",
            h("input", {
              type: "checkbox", checked: !!form.writeDiary,
              onChange: (e) => set("writeDiary", e.target.checked),
            })),
          row("日记长度", "影响日记提示词里的字数要求", h("select", {
            value: form.diaryLength, disabled: !form.writeDiary,
            onChange: (e) => set("diaryLength", e.target.value),
          }, diaryLengths.map((item) => h("option", { key: item.value, value: item.value }, item.label)))),
          row("日记风格", "影响日记的语气", h("select", {
            value: form.diaryStyle, disabled: !form.writeDiary,
            onChange: (e) => set("diaryStyle", e.target.value),
          }, diaryStyles.map((item) => h("option", { key: item.value, value: item.value }, item.label))))),

        h("div", { className: "card" },
          h("div", { className: "cardT" }, "高级"),
          row("工作区目录", "每日新会话放在哪个目录；留空优先使用 DSH 已注册的第一个工作区",
            h("input", {
              type: "text", value: form.workspaceDir, placeholder: "留空自动选择",
              onChange: (e) => set("workspaceDir", e.target.value),
            })),
          row("日记目录", "留空使用 DSH 数据目录下的 daily-life/diary"
            + (data && data.effective && data.effective.diaryDir ? `（当前：${data.effective.diaryDir}）` : ""),
            h("input", {
              type: "text", value: form.diaryDir, placeholder: "留空自动选择",
              onChange: (e) => set("diaryDir", e.target.value),
            }))),

        h("div", { className: "savebar" },
          h("div", { className: "grow" },
            err ? h("div", { className: "err" }, err) : null,
            msg ? h("div", { className: "ok" }, msg) : null,
            dirty && !msg ? h("div", { className: "hint" }, "有未保存的修改") : null),
          h("button", { className: "ghost", onClick: () => { load(); setDirty(false); }, disabled: busy }, "放弃修改"),
          h("button", { onClick: save, disabled: busy || !dirty }, busy ? "保存中…" : "保存设置")));
    }

    function apply(ctx) {
      ctx.effect(
        () => ctx.slots.inject("settings.section", () => ctx.slots.register({
          name: "settings.section",
          id: "daily-life",
          order: 80,
          label: () => "每日简报",
        }, DailyLifePanel)),
        "dsh-daily-briefing: settings section");
    }

    exports.apply = apply;
    exports.inject = ["slots"];
    exports.DailyLifePanel = DailyLifePanel;
    return module.exports;
  },
});
