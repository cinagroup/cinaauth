import { CinaAuth } from "cinaauth";
import { haveIBeenPwned } from "cinaauth/plugins";

export const auth = CinaAuth({
	plugins: [haveIBeenPwned()],
});
