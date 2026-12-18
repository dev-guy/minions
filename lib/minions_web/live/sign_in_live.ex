defmodule MinionsWeb.SignInLive do
  @moduledoc """
  AshAuthentication's sign-in page with the animated brand mark in place of its static banner.
  """
  use MinionsWeb, :live_view

  alias AshAuthentication.Phoenix.Components.SignIn

  @impl true
  def mount(params, session, socket),
    do: AshAuthentication.Phoenix.SignInLive.mount(params, session, socket)

  @impl true
  def handle_params(params, uri, socket),
    do: AshAuthentication.Phoenix.SignInLive.handle_params(params, uri, socket)

  @impl true
  def render(assigns) do
    ~H"""
    <div class="min-h-screen flex flex-col items-center justify-center gap-8 px-4 py-12 dark:bg-gray-900">
      <div id="sign-in-brand" class="flex items-baseline justify-center gap-3">
        <span id="sign-in-brand-mark" class="brand-mark" phx-hook="BrandMark" phx-update="ignore">
          <img src={~p"/images/minion-user.png"} width="52" height="45" alt="" />
          <span class="brand-window" aria-hidden="true">
            <img src={~p"/images/minion-user.png"} width="52" height="45" alt="" />
          </span>
        </span>
        <span
          id="sign-in-brand-name"
          class="sign-in-brand-name brand-bounce text-3xl leading-none font-semibold tracking-tight"
          phx-hook=".BrandBounce"
          phx-update="ignore"
        >
          minions
        </span>
        <script :type={Phoenix.LiveView.ColocatedHook} name=".BrandBounce">
          // Bounces once on load (the brand-bounce class) and again on each click.
          export default {
            mounted() {
              this.el.addEventListener("animationend", () =>
                this.el.classList.remove("brand-bounce"),
              )
              this.el.addEventListener("click", () => {
                this.el.classList.remove("brand-bounce")
                // Reflow so the removed animation restarts when the class returns.
                void this.el.offsetWidth
                this.el.classList.add("brand-bounce")
              })
            },
          }
        </script>
      </div>
      <.live_component
        module={SignIn}
        otp_app={@otp_app}
        live_action={@live_action}
        path={@path}
        auth_routes_prefix={@auth_routes_prefix}
        resources={@resources}
        reset_path={@reset_path}
        register_path={@register_path}
        id="sign-in"
        overrides={@overrides}
        current_tenant={@current_tenant}
        context={@context}
        gettext_fn={@gettext_fn}
      />
    </div>
    """
  end
end
