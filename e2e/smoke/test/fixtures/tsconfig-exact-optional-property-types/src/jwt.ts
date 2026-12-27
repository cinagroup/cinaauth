import { CinaAuth } from "cinaauth";
import { jwt } from "cinaauth/plugins";

export const auth = CinaAuth({
	plugins: [jwt()],
});
