export type Testimonial = {
  quote: string;
  name: string;
  role?: string;
};

export const testimonials: Testimonial[] = [
  {
    quote:
      "My sister didn't need a crypto wallet or an app. She opened the link, entered her payout details, and got local money.",
    name: "Kwame A.",
    role: "Sample tester",
  },
  {
    quote:
      "Seeing the 2% fee and exact local-currency estimate upfront before approving in my wallet makes sending feel transparent.",
    name: "Abena M.",
    role: "Sample tester",
  },
  {
    quote:
      "Adding a PIN and an expiry date gives peace of mind—if a gift isn't claimed, I can reclaim it right from the dashboard.",
    name: "Kofi O.",
    role: "Sample tester",
  },
];
