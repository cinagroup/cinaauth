import { apiKey } from "@cinaauth/api-key";
import { CinaAuth } from "cinaauth";

export const auth = CinaAuth({
	plugins: [apiKey()],
});
