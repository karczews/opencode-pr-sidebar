import { registerHooks } from "node:module";

const prefix = "opentui:runtime-module:";
registerHooks({
	resolve(specifier, context, nextResolve) {
		if (specifier.startsWith(prefix)) {
			return nextResolve(decodeURIComponent(specifier.slice(prefix.length)), context);
		}
		return nextResolve(specifier, context);
	},
});
