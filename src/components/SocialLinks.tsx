import { stack } from '../data'

const socials = stack.branding.socials

export function SocialLinks({ className = 'social-links' }: { className?: string }) {
  return (
    <div className={className}>
      <a href={socials.x_url} target="_blank" rel="noopener noreferrer">
        X · {socials.x}
      </a>
      <a href={socials.instagram_url} target="_blank" rel="noopener noreferrer">
        Instagram · {socials.instagram}
      </a>
      <a href="https://www.twitch.tv/thestackisback" target="_blank" rel="noopener noreferrer">
        Twitch · thestackisback
      </a>
      <a href={`mailto:${socials.guest_email}`}>
        Email · {socials.guest_email}
      </a>
    </div>
  )
}
