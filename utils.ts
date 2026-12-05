// Подключение define для маршрутов и островков
import { createDefine } from "fresh";

// Общее состояние для middleware, layouts и маршрутов (пока пустое)
export type State = Record<string, never>;

export const define = createDefine<State>();
