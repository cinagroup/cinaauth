import { electron } from "@cinaauth/electron";
import { CinaAuth } from "cinaauth";

export const auth = CinaAuth({
	plugins: [electron()],
});
