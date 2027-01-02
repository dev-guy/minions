defmodule MinionsWeb.AuthOverrides do
  use AshAuthentication.Phoenix.Overrides

  override AshAuthentication.Phoenix.Components.SignIn do
    set :root_class, "w-full max-w-md flex flex-col gap-8"
    # MinionsWeb.SignInLive renders the animated brand mark instead.
    set :show_banner, false
  end

  # The sign-in page is black in both themes.
  override AshAuthentication.Phoenix.Components.Password.Input do
    set :label_class, "block text-sm font-medium text-white mb-1"

    @base_input_class """
    appearance-none block w-full px-3 py-2 border rounded-md bg-transparent text-white
    shadow-sm placeholder-gray-400 focus:outline-none sm:text-sm
    """

    set :input_class,
        @base_input_class <> "border-gray-300 focus:ring-blue-400 focus:border-blue-500"

    set :input_class_with_error,
        @base_input_class <> "border-red-400 focus:border-red-400 focus:ring-red-300"
  end

  override AshAuthentication.Phoenix.Components.Banner do
    set :root_class, "minions-auth-banner w-full flex items-start justify-center gap-3"
    set :image_url, "/images/minion-user-cropped.png"
    set :dark_image_url, nil

    set :image_class, "block h-8 w-8 object-contain"
    # The logo and name are not links.
    set :href_url, nil
    set :text, Application.compile_env!(:minions, :app_name)

    set :text_class,
        "m-0 text-3xl leading-none font-semibold tracking-tight text-gray-900 dark:text-white"
  end
end
