import { CinaAuth } from "cinaauth";
import { testUtils } from "cinaauth/plugins";

export const auth = CinaAuth({
	plugins: [testUtils()],
});
