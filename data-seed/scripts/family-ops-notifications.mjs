import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import webpush from "web-push";
import { XMLParser } from "fast-xml-parser";

const root = process.cwd();
const projectPath = process.env.FAMILY_OPS_PROJECT_PATH || "project.xml";
const dataDirectory = path.posix.dirname(projectPath);
const relativeDataDirectory = dataDirectory === "." ? "" : dataDirectory;
const configPath = path.posix.join(relativeDataDirectory, "push_config.xml");
const subscriptionsPath = path.posix.join(relativeDataDirectory, "push_subscriptions.xml");
const statePath = path.posix.join(relativeDataDirectory, "push_state.xml");
const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  trimValues: true,
  parseTagValue: false,
  isArray: name => ["batch", "task", "subscription", "subtask", "member"].includes(name)
});
function assertRepoPath(filePath) {
  const resolved = path.resolve(root, filePath);
  if (!resolved.startsWith(`${root}${path.sep}`)) {
    throw new Error(`Path escapes the data repository: ${filePath}`);
  }
  return resolved;
}

async function readXml(filePath) {
  return parser.parse(await readFile(assertRepoPath(filePath), "utf8"));
}

async function readState() {
  try {
    return await readXml(statePath);
  } catch (error) {
    if (error.code === "ENOENT") return { push_state: { last_processed_sha: "" } };
    throw error;
  }
}

function array(value) {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

function text(value) {
  if (value === undefined || value === null) return "";
  if (typeof value === "object" && "#text" in value) return String(value["#text"] || "").trim();
  return String(value).trim();
}

function escapeXml(value) {
  return String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

function normalizeSubscription(subscription) {
  const legacyDailyReminder = text(subscription.daily_reminder) === "true";
  return {
    ...subscription,
    summary_enabled: text(subscription.summary_enabled) || (legacyDailyReminder ? "true" : "false"),
    summary_days: text(subscription.summary_days) || (legacyDailyReminder ? "daily" : ""),
    summary_time: text(subscription.summary_time) || text(subscription.reminder_time) || "20:00",
    last_summary_date: text(subscription.last_summary_date) || text(subscription.last_reminder_date)
  };
}

function serializeSubscriptions(subscriptions) {
  const entries = subscriptions.map(subscription => `  <subscription>
    <endpoint>${escapeXml(text(subscription.endpoint))}</endpoint>
    <p256dh>${escapeXml(text(subscription.p256dh))}</p256dh>
    <auth>${escapeXml(text(subscription.auth))}</auth>
    <member>${escapeXml(text(subscription.member))}</member>
    <new_task_notifications>${text(subscription.new_task_notifications) === "true" ? "true" : "false"}</new_task_notifications>
    <completed_task_notifications>${text(subscription.completed_task_notifications) === "true" ? "true" : "false"}</completed_task_notifications>
    <assignment_notifications>${text(subscription.assignment_notifications) === "true" ? "true" : "false"}</assignment_notifications>
    <assignment_members>${escapeXml(text(subscription.assignment_members))}</assignment_members>
    <summary_enabled>${text(subscription.summary_enabled) === "true" ? "true" : "false"}</summary_enabled>
    <summary_days>${escapeXml(text(subscription.summary_days))}</summary_days>
    <summary_time>${escapeXml(text(subscription.summary_time) || "20:00")}</summary_time>
    <timezone>${escapeXml(text(subscription.timezone) || "UTC")}</timezone>
    <last_summary_date>${escapeXml(text(subscription.last_summary_date))}</last_summary_date>
  </subscription>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<push_subscriptions>\n${entries}${entries ? "\n" : ""}</push_subscriptions>\n`;
}

function serializeState(sha) {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<push_state>\n  <last_processed_sha>${escapeXml(sha)}</last_processed_sha>\n</push_state>\n`;
}

function readBatchPaths(project) {
  const batches = array(project.project?.batches?.batch);
  return batches.map(batch => {
    const file = batch["@_file"] || text(batch.file);
    if (!file || path.posix.isAbsolute(file) || file.split("/").includes("..")) {
      throw new Error(`Invalid task batch path in ${projectPath}: ${file}`);
    }
    return path.posix.join(relativeDataDirectory, file);
  });
}

async function readTaskFiles(paths) {
  const tasks = [];
  for (const filePath of paths) {
    const parsed = await readXml(filePath);
    tasks.push(...array(parsed.tasks?.task));
  }
  return tasks;
}

function taskSnapshot(tasks) {
  return new Map(tasks.map(task => [text(task.id), {
    task,
    status: text(task.status).toUpperCase(),
    assignee: text(task.assignee)
  }]).filter(([id]) => id));
}

function readSnapshotAtCommit(sha) {
  const projectText = execFileSync("git", ["show", `${sha}:${projectPath}`], { encoding: "utf8" });
  const project = parser.parse(projectText);
  const tasks = [];
  for (const filePath of readBatchPaths(project)) {
    const batchText = execFileSync("git", ["show", `${sha}:${filePath}`], { encoding: "utf8" });
    tasks.push(...array(parser.parse(batchText).tasks?.task));
  }
  return taskSnapshot(tasks);
}

function collectEvents(previous, current) {
  const added = [];
  const completed = [];
  const assigned = [];
  if (!previous) return { added, completed, assigned };

  for (const [id, entry] of current) {
    const prior = previous.get(id);
    if (!prior) {
      added.push(entry.task);
      if (entry.assignee) assigned.push({ task: entry.task, assignee: entry.assignee });
      continue;
    }
    if (prior.status !== "DONE" && entry.status === "DONE") completed.push(entry.task);
    if (entry.assignee && entry.assignee.toLocaleLowerCase() !== prior.assignee.toLocaleLowerCase()) {
      assigned.push({ task: entry.task, assignee: entry.assignee });
    }
  }
  return { added, completed, assigned };
}

function localClock(timeZone, now) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
    hourCycle: "h23"
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  const weekdays = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
  return {
    date: `${values.year}-${values.month}-${values.day}`,
    minutes: Number(values.hour) * 60 + Number(values.minute),
    weekday: weekdays[values.weekday]
  };
}

function summaryIsDue(subscription, now) {
  if (text(subscription.summary_enabled) !== "true") return false;
  const time = text(subscription.summary_time);
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  if (!match) throw new Error(`Invalid summary time for ${text(subscription.member) || "a subscription"}`);

  const timeZone = text(subscription.timezone) || "UTC";
  const local = localClock(timeZone, now);
  const days = text(subscription.summary_days);
  const dayIsSelected = days === "daily" || days.split(",").map(value => value.trim()).includes(String(local.weekday));
  return dayIsSelected
    && local.minutes >= Number(match[1]) * 60 + Number(match[2])
    && text(subscription.last_summary_date) !== local.date;
}

function summaryPayload(tasks) {
  const toDo = tasks.filter(task => text(task.status).toUpperCase() === "TODO").length;
  const inProgress = tasks.filter(task => text(task.status).toUpperCase() === "IN_PROGRESS").length;
  const status = [
    inProgress ? `${inProgress} w trakcie` : "",
    toDo ? `${toDo} do rozpoczęcia` : ""
  ].filter(Boolean);
  return {
    title: "Czas zaplanować kolejne zadania",
    body: `${status.length ? `${status.join(" · ")}. ` : "Brak zadań w trakcie i oczekujących na rozpoczęcie. "}Zaplanuj zadania na nadchodzący okres.`,
    tag: "family-ops-summary",
    url: "./"
  };
}

function taskNames(tasks) {
  const names = tasks.slice(0, 3).map(task => text(task.title) || text(task.id));
  const extra = Math.max(0, tasks.length - names.length);
  return [...names, ...(extra ? [`i ${extra} więcej`] : [])].join(" · ");
}

function taskEventPayload(tasks, kind) {
  const title = kind === "new"
    ? tasks.length === 1 ? "Dodano nowe zadanie" : `Dodano ${tasks.length} nowych zadań`
    : tasks.length === 1 ? "Zadanie zostało zakończone" : `Zakończono ${tasks.length} zadań`;
  return {
    title,
    body: taskNames(tasks),
    tag: `family-ops-${kind}-${new Date().toISOString().slice(0, 13)}`,
    url: "./"
  };
}

function assignmentPayload(assignments) {
  const lines = assignments.slice(0, 3).map(({ task, assignee }) => `${text(task.title) || text(task.id)} → ${assignee}`);
  const extra = Math.max(0, assignments.length - lines.length);
  return {
    title: assignments.length === 1 ? "Przypisano nowe zadanie" : `${assignments.length} nowych przypisań`,
    body: [...lines, ...(extra ? [`i ${extra} więcej`] : [])].join(" · "),
    tag: `family-ops-assigned-${new Date().toISOString().slice(0, 13)}`,
    url: "./"
  };
}

async function send(subscription, payload) {
  await webpush.sendNotification({
    endpoint: text(subscription.endpoint),
    keys: { p256dh: text(subscription.p256dh), auth: text(subscription.auth) }
  }, JSON.stringify(payload), {
    TTL: 60 * 60,
    urgency: "normal"
  });
}

function hasActivePreference(subscription) {
  return text(subscription.new_task_notifications) === "true"
    || text(subscription.completed_task_notifications) === "true"
    || text(subscription.assignment_notifications) === "true"
    || text(subscription.summary_enabled) === "true";
}

async function writeXml(filePath, xml) {
  await writeFile(assertRepoPath(filePath), xml);
}

async function main() {
  const [project, configXml, subscriptionsXml, stateXml] = await Promise.all([
    readXml(projectPath),
    readXml(configPath),
    readXml(subscriptionsPath),
    readState()
  ]);
  const currentSha = process.env.GITHUB_SHA || execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  const lastProcessedSha = text(stateXml.push_state?.last_processed_sha);
  const previous = lastProcessedSha ? readSnapshotAtCommit(lastProcessedSha) : null;
  const tasks = await readTaskFiles(readBatchPaths(project));
  const current = taskSnapshot(tasks);
  const events = collectEvents(previous, current);
  const eventCount = events.added.length + events.completed.length + events.assigned.length;
  const subscriptions = array(subscriptionsXml.push_subscriptions?.subscription).map(normalizeSubscription);
  const now = new Date();
  const expiredEndpoints = new Set();
  let subscriptionsChanged = false;
  let deliveryFailed = false;
  const activeSubscriptions = subscriptions.filter(hasActivePreference);
  const publicKey = text(configXml.push_config?.public_key);

  if (activeSubscriptions.length) {
    const privateKey = process.env.VAPID_PRIVATE_KEY;
    const subject = process.env.VAPID_SUBJECT;
    if (!publicKey || !privateKey || !subject) {
      throw new Error("Set the public VAPID key in push_config.xml and VAPID_PRIVATE_KEY and VAPID_SUBJECT in Actions secrets.");
    }
    webpush.setVapidDetails(subject, publicKey, privateKey);
  }

  for (const subscription of activeSubscriptions) {
    const endpoint = text(subscription.endpoint);
    try {
      if (events.added.length && text(subscription.new_task_notifications) === "true") {
        await send(subscription, taskEventPayload(events.added, "new"));
      }
      if (events.completed.length && text(subscription.completed_task_notifications) === "true") {
        await send(subscription, taskEventPayload(events.completed, "completed"));
      }
      if (events.assigned.length && text(subscription.assignment_notifications) === "true") {
        const watchedMembers = text(subscription.assignment_members).split(",").map(name => name.trim().toLocaleLowerCase()).filter(Boolean);
        const matchingAssignments = events.assigned.filter(({ assignee }) => watchedMembers.includes(assignee.toLocaleLowerCase()));
        if (matchingAssignments.length) await send(subscription, assignmentPayload(matchingAssignments));
      }
      if (summaryIsDue(subscription, now)) {
        await send(subscription, summaryPayload(tasks));
        const local = localClock(text(subscription.timezone) || "UTC", now);
        subscription.last_summary_date = local.date;
        subscriptionsChanged = true;
      }
    } catch (error) {
      const statusCode = error.statusCode || error.status;
      if (statusCode === 404 || statusCode === 410) {
        expiredEndpoints.add(endpoint);
        subscriptionsChanged = true;
        continue;
      }
      deliveryFailed = true;
      console.error(`Push delivery failed for a subscription: ${error.message}`);
    }
  }

  if (expiredEndpoints.size) {
    const remaining = subscriptions.filter(subscription => !expiredEndpoints.has(text(subscription.endpoint)));
    await writeXml(subscriptionsPath, serializeSubscriptions(remaining));
  } else if (subscriptionsChanged) {
    await writeXml(subscriptionsPath, serializeSubscriptions(subscriptions));
  }

  if (!lastProcessedSha || eventCount > 0) {
    await writeXml(statePath, serializeState(currentSha));
  }
  if (deliveryFailed) {
    throw new Error("One or more push deliveries failed. See the failed endpoint details above.");
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
