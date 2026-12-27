import { CinaAuth } from "cinaauth";
import { oauthPopup } from "cinaauth/plugins";

export const auth = CinaAuth({
	plugins: [oauthPopup()],
});
