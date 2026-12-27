export default defineNuxtConfig({
	devtools: {
		enabled: false,
	},
	nitro: {
		externals: {
			// Nitro's file tracing omits the Node entry of this conditional export.
			inline: ["@better-auth/utils"],
		},
	},
});
