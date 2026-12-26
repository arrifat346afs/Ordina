import { create } from "zustand"
import type { Status, Task, TaskFields } from "../task-model"
import { initialWorkspace, saveWorkspace } from "./workspace-storage"

type TasksStore = {
  tasks: Task[]
  addTasks: (...tasks: Task[]) => void
  updateTask: (id: string, update: (task: Task) => Task) => void
  updateTaskFields: (id: string, fields: Partial<TaskFields> & { checklist?: Task["checklist"] }) => void
  deleteTask: (id: string) => void
  toggleComplete: (id: string) => void
  toggleCheck: (id: string, itemId: string) => void
}

function withStatus(task: Task, status: Status): Task {
  return {
    ...task,
    status,
    previousStatus: status === "done" && task.status !== "done" ? task.status : task.previousStatus,
  }
}

export const useTasksStore = create<TasksStore>((set, get) => ({
  tasks: initialWorkspace.tasks,
  addTasks: (...added) => set(({ tasks }) => ({ tasks: [...tasks, ...added] })),
  updateTask: (id, update) => set(({ tasks }) => ({ tasks: tasks.map((task) => task.id === id ? update(task) : task) })),
  updateTaskFields: (id, fields) => get().updateTask(id, (task) => ({ ...withStatus(task, fields.status ?? task.status), ...fields })),
  deleteTask: (id) => set(({ tasks }) => ({ tasks: tasks.filter((task) => task.id !== id) })),
  toggleComplete: (id) => get().updateTask(id, (task) => withStatus(task, task.status === "done" ? task.previousStatus ?? "planned" : "done")),
  toggleCheck: (id, itemId) => get().updateTask(id, (task) => ({
    ...task,
    checklist: task.checklist.map((item) => item.id === itemId ? { ...item, checked: !item.checked } : item),
  })),
}))

useTasksStore.subscribe(({ tasks }, previous) => {
  if (tasks !== previous.tasks) saveWorkspace({ tasks })
})
