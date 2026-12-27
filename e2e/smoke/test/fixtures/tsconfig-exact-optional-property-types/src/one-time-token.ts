import { CinaAuth } from "cinaauth";
import { oneTimeToken } from "cinaauth/plugins";

export const auth = CinaAuth({
	plugins: [oneTimeToken()],
});
