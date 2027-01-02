import { api } from "./http";

export const getNameStatus = () => api("/users/me/name");
export const changeName = (name) => api("/users/me/name", { method: "PATCH", body: { name } });