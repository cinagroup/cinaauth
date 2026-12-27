import { CinaAuth } from "cinaauth";
import { phoneNumber } from "cinaauth/plugins";

export const auth = CinaAuth({
	plugins: [phoneNumber()],
});
