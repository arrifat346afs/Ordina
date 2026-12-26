import type { Task, TaskFields } from "./task-model"

function seed(id: string, title: string, status: Task["status"], fields: Partial<Omit<Task, "checklist">> = {}, items: string[] = [], complete = 0): Task {
  return {
    id, title, status, project: "Personal", priority: "Medium", due: "", description: "", notes: "",
    ...fields,
    checklist: items.map((label, index) => ({ id: `${id}-${index}`, label, checked: index < complete })),
  }
}

export const seedTasks = [
  seed("research", "Research note apps for desktop", "inbox", {
    relatedNote: { title: "Desktop notes research", updated: "2025-01-22", body: "Compare offline access, search, and export before choosing a desktop notes app." },
  }),
  seed("hike", "Plan weekend hike", "inbox"),
  seed("groceries", "Buy groceries", "inbox", {}, ["Milk", "Fruit", "Bread", "Eggs", "Pasta"]),
  seed("reading", "Read: Building a calmer work routine", "inbox", {
    project: "Learning", bookmarked: true,
    description: "Reading queue: look for ways to protect focus time, batch notifications, and end the day with a short review.",
  }),
  seed("brief", "Write project brief", "planned", {
    project: "Side Project", due: "2025-01-24",
    description: "A short brief to align the goals, scope, and key features for the next iteration.",
    relatedNote: {
      title: "Project Brief (Draft)", updated: "2025-01-22",
      body: "Goals\nAgree on what the next iteration should accomplish.\n\nScope\nIdentify key features, what stays out, and how we will measure success.\n\nReview\nShare the draft with the stakeholder before starting development.",
    },
  }, ["Define scope", "Outline key features", "Note success criteria", "Share with stakeholder"]),
  seed("sync", "Team sync preparation", "planned", { project: "Work", due: "2025-01-27" }, ["Review updates", "Prepare talking points"], 1),
  seed("flight", "Book flight for trip", "planned", { project: "Travel", due: "2025-02-02" }),
  seed("auth", "Implement authentication", "progress", { project: "Work", priority: "High", due: "2025-01-26" }, ["Set up auth provider", "Build sign-in / sign-up UI", "Test and fix issues"], 2),
  seed("blog", "Draft blog post", "progress", { project: "Writing", due: "2025-01-25" }, ["Outline", "Write first draft", "Edit and polish"], 1),
  seed("repo", "Set up project repository", "done", { project: "Work", due: "2025-01-20" }),
  seed("review", "Review design feedback", "done", { project: "Work", due: "2025-01-21" }),
  seed("organize", "Organize notes from meeting", "done", { due: "2025-01-22" }),
] satisfies Task[]

export function newTaskFields(status: Task["status"], due = ""): TaskFields {
  return { title: "", description: "", status, project: "Personal", priority: "Medium", due }
}
