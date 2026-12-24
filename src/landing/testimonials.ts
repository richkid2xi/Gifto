export type Testimonial = {
  quote: string;
  name: string;
  role?: string;
};

export const testimonials: Testimonial[] = [
  {
    quote:
      "My sister didn't need a crypto wallet or an app. She opened the link, entered her MoMo number, and got cedis.",
    name: "Kwame A.",
    role: "Sample tester · Accra",
  },
  {
    quote:
      "Seeing the 2% fee and exact cedi estimate upfront before approving in my wallet makes sending feel transparent.",
    name: "Abena M.",
    role: "Sample tester · Kumasi",
  },
  {
    quote:
      "Adding a PIN and an expiry date gives peace of mind—if a gift isn't claimed, I can reclaim it right from the dashboard.",
    name: "Kofi O.",
    role: "Sample tester · Takoradi",
  },
];
