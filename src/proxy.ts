import { clerkMiddleware } from "@clerk/nextjs/server";

// Makes the Clerk session available to the server. Protected pages check it
// themselves, and Convex functions enforce all data access.
//
// The content security policy starts from Clerk's own, which already allows
// its sign-up challenge, and adds the Convex deployment.
const convex = new URL(process.env.NEXT_PUBLIC_CONVEX_URL!);
const convexSocket = `${convex.protocol === "https:" ? "wss" : "ws"}://${convex.host}`;

export default clerkMiddleware({
  contentSecurityPolicy: {
    // Scripts run only with this request's nonce, not because of their origin.
    strict: true,
    directives: {
      "base-uri": ["self"],
      "connect-src": [convex.origin, convexSocket],
      "frame-ancestors": ["none"],
      // Clerk draws one image on the sign-up form from inline data, and
      // previews a new profile picture from a blob.
      "img-src": ["data:", "blob:"],
      "object-src": ["none"],
    },
  },
});

export const config = {
  matcher: [
    // Skip Next.js internals and static files.
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
