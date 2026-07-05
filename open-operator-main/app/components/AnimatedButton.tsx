import { motion } from "framer-motion";
import { useWindowSize } from "usehooks-ts";

interface AnimatedButtonProps {
  type?: "button" | "submit";
  onClick?: () => void;
  className?: string;
  children: React.ReactNode;
}

export default function AnimatedButton({
  type = "button",
  onClick,
  className = "",
  children
}: AnimatedButtonProps) {
  const { width } = useWindowSize();
  const isMobile = width ? width < 768 : false;

  return (
    <motion.button
      type={type}
      onClick={onClick}
      className={`absolute right-2 top-1/2 -translate-y-1/2 px-5 py-2.5 bg-gradient-to-r from-[#9945ff] to-[#14f195] hover:from-[#8835ee] hover:to-[#12e085] text-white font-semibold transition-all rounded-lg shadow-lg shadow-[#9945ff]/25 hover:shadow-[#9945ff]/40 ${className} group`}
      whileHover={{ scale: 1.03 }}
      whileTap={{ scale: 0.97 }}
      transition={{
        type: "spring",
        stiffness: 400,
        damping: 17
      }}
    >
      <span className="flex items-center gap-2 font-ppsupply">
        {children}
        {!isMobile && (
          <>
            <span className="text-xs opacity-60 group-hover:opacity-100 transition-opacity bg-white/10 px-1.5 py-0.5 rounded">⌘↵</span>
          </>
        )}
      </span>
    </motion.button>
  );
} 