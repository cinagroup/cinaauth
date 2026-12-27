import { expo } from "@cinaauth/expo";
import { CinaAuth } from "cinaauth";

export const auth = CinaAuth({
	plugins: [expo()],
});
