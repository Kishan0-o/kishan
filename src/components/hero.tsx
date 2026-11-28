"use client";

import { ArrowDown } from "lucide-react";
import MagneticButton from "./magnetic-button";

import { useLenis } from "lenis/react";

export default function Hero() {
    const lenis = useLenis();

    const scrollToProjects = (e?: React.MouseEvent) => {
        e?.preventDefault();
        if (lenis) {
            lenis.scrollTo("#projects", {
                duration: 2,
                offset: -100, // Account for fixed navbar
                easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)), // Exponential ease-out for premium feel
            });
        }
    };

    return (
        <section className="relative min-h-[100svh] pt-24 pb-16 flex items-center justify-center overflow-hidden">
            {/* Background Ambience - Pure radial gradients (zero GPU blur texture cost) */}
            <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none">
                <div
                    className="absolute inset-0"
                    style={{
                        background:
                            "radial-gradient(ellipse 65% 50% at 50% 42%, rgba(30, 58, 138, 0.22), transparent 70%), radial-gradient(circle at 85% 85%, rgba(88, 28, 135, 0.16), transparent 50%), radial-gradient(circle at 10% 20%, rgba(49, 46, 129, 0.16), transparent 50%)",
                    }}
                />
            </div>

            <div className="relative z-10 text-center px-4 md:px-8 max-w-6xl mx-auto w-full">
                {/* Badge */}
                <div className="inline-block mb-8 md:mb-10 w-full">
                    <div className="inline-flex items-center px-4 py-1.5 rounded-full border border-white/10 bg-white/5 backdrop-blur-xl text-xs sm:text-sm font-medium text-blue-300 tracking-[0.2em] shadow-[0_0_30px_rgba(59,130,246,0.15)] uppercase">
                        <span className="w-1.5 h-1.5 rounded-full bg-blue-400 mr-2 animate-pulse" />
                        Video Editor — Available for Hire
                    </div>
                </div>

                {/* Main Title */}
                <h1 className="text-6xl md:text-8xl lg:text-9xl font-bold tracking-tighter text-white mb-8 leading-[0.9] w-full flex flex-col items-center">
                    <span className="block w-full bg-gradient-to-b from-white via-white/90 to-white/40 bg-clip-text text-transparent drop-shadow-sm pb-2">
                        KISHAN
                    </span>
                    <span className="block w-full text-transparent bg-clip-text bg-gradient-to-r from-blue-400 via-indigo-400 to-purple-400 pb-4 filter drop-shadow-[0_0_30px_rgba(59,130,246,0.25)]">
                        KUMAR
                    </span>
                </h1>

                {/* Subtitle */}
                <p className="text-lg md:text-xl text-gray-400 max-w-2xl mx-auto font-light leading-relaxed mb-12 sm:mb-16 md:px-0">
                    Turning raw footage into visual stories — with precise cuts, pacing, and a touch of <span className="text-white font-medium drop-shadow-[0_0_15px_rgba(255,255,255,0.4)]">cinematic magic</span>.
                </p>

                {/* Buttons */}
                <div className="flex flex-col sm:flex-row items-center justify-center gap-4 sm:gap-6 w-full max-w-md mx-auto sm:max-w-none">
                    <MagneticButton>
                        <a
                            href="#projects"
                            onClick={scrollToProjects}
                            className="group relative inline-flex items-center justify-center w-full sm:w-auto px-8 sm:px-10 py-4 text-base sm:text-lg font-semibold text-black bg-white rounded-full overflow-hidden transition-all duration-500 hover:scale-105 hover:shadow-[0_0_40px_rgba(255,255,255,0.4)] cursor-pointer"
                        >
                            <span className="relative z-10 flex items-center">
                                View Work
                            </span>
                        </a>
                    </MagneticButton>

                    <MagneticButton>
                        <a
                            href="/contact"
                            className="group inline-flex items-center justify-center w-full sm:w-auto px-8 sm:px-10 py-4 text-base sm:text-lg font-medium text-white bg-white/5 border border-white/10 rounded-full backdrop-blur-2xl transition-all duration-500 hover:bg-white/10 hover:border-white/20 hover:shadow-[0_0_30px_rgba(255,255,255,0.1)]"
                        >
                            Contact Me
                        </a>
                    </MagneticButton>
                </div>
            </div>

            {/* Scroll Indicator */}
            <div className="absolute bottom-8 sm:bottom-12 left-1/2 -translate-x-1/2">
                <button
                    onClick={scrollToProjects}
                    className="flex flex-col items-center gap-3 text-white/40 hover:text-white transition-colors duration-500"
                >
                    <span className="text-[9px] sm:text-[10px] tracking-[0.3em] uppercase font-medium">Scroll</span>
                    <ArrowDown className="animate-bounce" size={18} strokeWidth={1.5} />
                </button>
            </div>
        </section>
    );
}
